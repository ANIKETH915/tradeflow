package com.tradeflow.config;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.*;

class DatabaseProbeTest {
    private final DataSource database = mock(DataSource.class);
    private final DatabaseProbe probe = new DatabaseProbe(database);
    private final DatabaseHealth health = new DatabaseHealth(probe);

    @Test
    void aFrozenDatabaseIsAnsweredInTimeWithOneConnectionHoweverManyAsk() throws Exception {
        var thaw = new CountDownLatch(1);
        when(database.getConnection()).thenAnswer(call -> {
            thaw.await();
            throw new SQLException("frozen", "08006");
        });
        var callers = Executors.newFixedThreadPool(20);
        try {
            Callable<Boolean> ask = probe::isReady;
            var answers = assertTimeoutPreemptively(Duration.ofSeconds(8),
                    () -> callers.invokeAll(IntStream.range(0, 20).mapToObj(i -> ask).toList()));
            for (var answer : answers) assertFalse(answer.get());
            // Once the first wait is over, later checks are not made to wait again.
            assertTimeoutPreemptively(Duration.ofMillis(500), () -> assertFalse(probe.isReady()));
            assertEquals("DOWN", health.health().getStatus().getCode());
            verify(database, times(1)).getConnection();
        } finally {
            thaw.countDown();
            callers.shutdownNow();
        }
    }

    @Test
    void recoversByItselfAndReturnsEveryConnection() throws Exception {
        Connection connection = mock(Connection.class);
        when(connection.isValid(anyInt())).thenReturn(true);
        when(database.getConnection()).thenThrow(new SQLException("down", "08001")).thenReturn(connection);
        assertFalse(probe.isReady());
        Thread.sleep(2_100);
        assertTrue(probe.isReady());
        assertTrue(probe.isReady());
        assertEquals("UP", health.health().getStatus().getCode());
        verify(connection, Mockito.times(1)).close();
        verify(database, times(2)).getConnection();
    }
}
