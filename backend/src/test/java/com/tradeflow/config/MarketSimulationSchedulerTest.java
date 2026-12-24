package com.tradeflow.config;

import com.tradeflow.market.MarketStreamHandler;
import com.tradeflow.orders.ConditionalOrderProcessor;
import com.tradeflow.service.MarketSimulationService;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class MarketSimulationSchedulerTest {

    private final MarketSimulationService simulation = mock(MarketSimulationService.class);
    private final MarketStreamHandler stream = mock(MarketStreamHandler.class);
    private final ConditionalOrderProcessor orders = mock(ConditionalOrderProcessor.class);
    private final MarketSimulationScheduler scheduler =
            new MarketSimulationScheduler(simulation, stream, orders, true);

    @Test
    void broadcastsAfterSuccessfulUpdate() {
        when(simulation.advance(any(Instant.class))).thenReturn(5);
        scheduler.updateMarket();
        var order = inOrder(simulation, orders, stream);
        order.verify(simulation).advance(any(Instant.class));
        order.verify(orders).processPending();
        order.verify(stream).publishUpdate();
    }

    @Test
    void doesNothingWhileSimulationIsSwitchedOff() {
        new MarketSimulationScheduler(simulation, stream, orders, false).updateMarket();
        verifyNoInteractions(simulation, stream, orders);
    }

    @Test
    void doesNotBroadcastWhenNoQuoteChanges() {
        when(simulation.advance(any(Instant.class))).thenReturn(0);
        scheduler.updateMarket();
        verifyNoInteractions(stream);
    }

    @Test
    void doesNotBroadcastWhenSimulationFails() {
        when(simulation.advance(any(Instant.class))).thenThrow(new IllegalStateException("failed"));
        assertThrows(IllegalStateException.class, scheduler::updateMarket);
        verifyNoInteractions(stream, orders);
    }

    @Test
    void broadcastsWhenAnOrderCompletesWithoutANewQuote() {
        when(orders.processPending()).thenReturn(1);
        scheduler.updateMarket();
        verify(stream).publishUpdate();
    }
}
