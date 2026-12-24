package com.tradeflow.config;

import com.tradeflow.market.MarketStreamHandler;
import com.tradeflow.orders.ConditionalOrderProcessor;
import com.tradeflow.service.MarketSimulationService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

import java.time.Instant;

/**
 * Checks the simulation switch while running, not with a bean condition: the Docker image settles
 * conditions when it is built, before the deployed value is known.
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@Profile("!test & !postgres-test")
public class MarketSimulationScheduler {

    private final MarketSimulationService simulation;
    private final MarketStreamHandler stream;
    private final ConditionalOrderProcessor orders;
    private final boolean enabled;

    public MarketSimulationScheduler(MarketSimulationService simulation, MarketStreamHandler stream,
                                     ConditionalOrderProcessor orders,
                                     @Value("${tradeflow.simulation.enabled:false}") boolean enabled) {
        this.simulation = simulation;
        this.stream = stream;
        this.orders = orders;
        this.enabled = enabled;
    }

    /** Starts quickly so that a host waking from sleep replaces its stale prices almost at once. */
    @Scheduled(initialDelay = 1000, fixedRate = 60000)
    public void updateMarket() {
        if (!enabled) {
            return;
        }
        // The proxied transactional service commits before returning.
        int updated = simulation.advance(Instant.now());
        int completed = 0;
        try {
            completed = orders.processPending();
        } finally {
            if (updated > 0 || completed > 0) {
                stream.publishUpdate();
            }
        }
    }
}
