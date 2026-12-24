package com.tradeflow.security;

import org.junit.jupiter.api.Test;
import java.util.concurrent.atomic.AtomicLong;
import static org.junit.jupiter.api.Assertions.*;

class RequestBudgetTest {
    @Test
    void enforcesPerKeyLimitAndResetsAtBoundary() {
        AtomicLong time = new AtomicLong(0);
        RequestBudget budget = new RequestBudget(10, 60, time::get);
        assertTrue(budget.allow("a", 2));
        assertTrue(budget.allow("a", 2));
        assertFalse(budget.allow("a", 2));
        assertTrue(budget.allow("b", 2));
        time.set(59);
        assertFalse(budget.allow("a", 2));
        time.set(60);
        assertTrue(budget.allow("a", 2));
    }

    @Test
    void capacityDoesNotEvictActiveKeys() {
        AtomicLong time = new AtomicLong();
        RequestBudget budget = new RequestBudget(1, 60, time::get);
        assertTrue(budget.allow("a", 1));
        assertFalse(budget.allow("b", 1));
        assertFalse(budget.allow("a", 1));
        time.set(60);
        assertTrue(budget.allow("b", 1));
    }

    @Test
    void invalidConfigurationIsRejected() {
        assertThrows(IllegalArgumentException.class,
                () -> new RequestBudget(0, 60, System::nanoTime));
        assertThrows(IllegalArgumentException.class,
                () -> new RequestBudget(1, 0, System::nanoTime));
    }
}
