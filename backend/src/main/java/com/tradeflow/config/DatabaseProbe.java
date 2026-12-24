package com.tradeflow.config;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Answers "can the database be reached?" within three seconds, even when the database accepts
 * connections but never replies.
 *
 * <p>All callers share one probe on one daemon thread and a two-second result, so health checks can
 * neither use up the connection pool nor pile up on request threads during a long outage.
 */
@Component
public class DatabaseProbe {
    private static final Logger LOG = LoggerFactory.getLogger(DatabaseProbe.class);
    private static final int VALIDATION_TIMEOUT_SECONDS = 2;
    private static final long PROBE_WAIT_MILLIS = 3_000L;
    private static final long PROBE_CACHE_NANOS = TimeUnit.SECONDS.toNanos(2);
    private static final long FAILURE_LOG_INTERVAL_NANOS = TimeUnit.SECONDS.toNanos(30);

    private final DataSource dataSource;
    private final Object probeLock = new Object();
    private final AtomicLong lastFailureLogNanos = new AtomicLong(0L);
    private final ExecutorService probeExecutor = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "tradeflow-readiness-probe");
        thread.setDaemon(true);
        return thread;
    });

    private volatile CompletableFuture<Boolean> activeProbe;
    private volatile long activeProbeStartedNanos;
    private volatile long lastCompletedNanos;
    private volatile boolean lastReady;
    private volatile boolean hasCachedResult;

    public DatabaseProbe(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    public boolean isReady() {
        CompletableFuture<Boolean> probe;
        synchronized (probeLock) {
            long now = System.nanoTime();
            if (hasCachedResult && (now - lastCompletedNanos) < PROBE_CACHE_NANOS) {
                return lastReady;
            }
            if (activeProbe != null && !activeProbe.isDone()) {
                if ((now - activeProbeStartedNanos) >= TimeUnit.MILLISECONDS.toNanos(PROBE_WAIT_MILLIS)) {
                    return false;
                }
                probe = activeProbe;
            } else {
                CompletableFuture<Boolean> started = new CompletableFuture<>();
                activeProbe = started;
                activeProbeStartedNanos = now;
                probe = started;
                try {
                    probeExecutor.execute(() -> runProbe(started));
                } catch (RuntimeException rejected) {
                    started.complete(false);
                    activeProbe = null;
                    return false;
                }
            }
        }
        try {
            return Boolean.TRUE.equals(probe.get(PROBE_WAIT_MILLIS, TimeUnit.MILLISECONDS));
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        } catch (TimeoutException | ExecutionException failure) {
            logProbeFailure(failure.getClass().getSimpleName());
            return false;
        }
    }

    private void runProbe(CompletableFuture<Boolean> target) {
        boolean ready = false;
        try (Connection connection = dataSource.getConnection()) {
            ready = connection != null && connection.isValid(VALIDATION_TIMEOUT_SECONDS);
        } catch (SQLException | RuntimeException failure) {
            logProbeFailure(failure.getClass().getSimpleName());
        } finally {
            synchronized (probeLock) {
                lastReady = ready;
                lastCompletedNanos = System.nanoTime();
                hasCachedResult = true;
                if (activeProbe == target) {
                    activeProbe = null;
                }
            }
            target.complete(ready);
        }
    }

    private void logProbeFailure(String errorType) {
        long now = System.nanoTime();
        long previous = lastFailureLogNanos.get();
        if ((previous == 0L || (now - previous) >= FAILURE_LOG_INTERVAL_NANOS)
                && lastFailureLogNanos.compareAndSet(previous, now)) {
            LOG.warn("Readiness database probe failed: {}", errorType);
        }
    }

    @PreDestroy
    void shutdown() {
        probeExecutor.shutdownNow();
    }
}
