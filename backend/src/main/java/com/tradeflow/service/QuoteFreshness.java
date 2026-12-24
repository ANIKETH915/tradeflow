package com.tradeflow.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;

/**
 * Decides whether a simulated quote can still be traded.
 * With simulation disabled prices are fixed by configuration, so age carries no meaning.
 */
@Component
public class QuoteFreshness {

    private final boolean simulationEnabled;
    private final Duration maximumAge;

    public QuoteFreshness(@Value("${tradeflow.simulation.enabled:false}") boolean simulationEnabled,
                          @Value("${tradeflow.simulation.interval-seconds:300}") long intervalSeconds,
                          @Value("${tradeflow.market.max-quote-age-seconds:900}") long maximumAgeSeconds) {
        if (maximumAgeSeconds < 2 * intervalSeconds) {
            throw new IllegalArgumentException(
                    "Maximum quote age must be at least twice the simulation interval");
        }
        this.simulationEnabled = simulationEnabled;
        this.maximumAge = Duration.ofSeconds(maximumAgeSeconds);
    }

    public boolean isStale(Instant updatedAt) {
        return simulationEnabled && Instant.now().isAfter(updatedAt.plus(maximumAge));
    }

    public void requireFresh(Instant updatedAt) {
        if (isStale(updatedAt)) {
            throw new TradeRejectedException(TradeRejectedException.Code.QUOTE_STALE,
                    "The simulated price has not updated recently. Try again after the next update.");
        }
    }
}
