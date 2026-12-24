package com.tradeflow.analytics;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;

@Component
@Profile("!test & !postgres-test")
public class PortfolioSnapshotScheduler {
    private final PortfolioSnapshots snapshots;
    private final boolean enabled;

    public PortfolioSnapshotScheduler(PortfolioSnapshots snapshots,
                                      @Value("${tradeflow.simulation.enabled:false}") boolean enabled) {
        this.snapshots = snapshots;
        this.enabled = enabled;
    }

    @Scheduled(initialDelay = 20000, fixedRate = 300000)
    public void capture() {
        if (enabled) {
            snapshots.capture(Instant.now());
        }
    }
}
