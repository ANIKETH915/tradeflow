package com.tradeflow.orders;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

class OrderRulesTest {

    private final BigDecimal target = new BigDecimal("100.00");

    @Test
    void limitBuyUsesLowerOrEqualPrice() {
        assertTrue(OrderRules.isEligible(OrderRules.Type.LIMIT_BUY, target, target));
        assertTrue(OrderRules.isEligible(OrderRules.Type.LIMIT_BUY, new BigDecimal("99.99"), target));
        assertFalse(OrderRules.isEligible(OrderRules.Type.LIMIT_BUY, new BigDecimal("100.01"), target));
    }

    @Test
    void limitSellUsesHigherOrEqualPrice() {
        assertTrue(OrderRules.isEligible(OrderRules.Type.LIMIT_SELL, target, target));
        assertTrue(OrderRules.isEligible(OrderRules.Type.LIMIT_SELL, new BigDecimal("100.01"), target));
        assertFalse(OrderRules.isEligible(OrderRules.Type.LIMIT_SELL, new BigDecimal("99.99"), target));
    }

    @Test
    void stopLossUsesLowerOrEqualPrice() {
        assertTrue(OrderRules.isEligible(OrderRules.Type.STOP_LOSS, target, target));
        assertTrue(OrderRules.isEligible(OrderRules.Type.STOP_LOSS, new BigDecimal("90.00"), target));
        assertFalse(OrderRules.isEligible(OrderRules.Type.STOP_LOSS, new BigDecimal("101.00"), target));
    }

    @Test
    void trailingStopIsAPriceTheStockCanHave() {
        BigDecimal tick = new BigDecimal("0.05");
        // 3% under 17850.35 is 17314.8395.
        assertEquals(new BigDecimal("17314.80"),
                OrderRules.trailingStop(new BigDecimal("17850.35"), null, new BigDecimal("3.00"), tick));
        assertEquals(new BigDecimal("97.95"),
                OrderRules.trailingStop(target, new BigDecimal("2.03"), null, tick));
        assertEquals(new BigDecimal("95.00"),
                OrderRules.trailingStop(target, null, new BigDecimal("5.00"), tick));
        assertEquals(tick, OrderRules.trailingStop(new BigDecimal("1.00"), new BigDecimal("5.00"), null, tick));
    }

    @Test
    void onlyMultiplesOfTheTickFitAStock() {
        BigDecimal tick = new BigDecimal("0.05");
        assertTrue(OrderRules.onTick(tick, target, null, new BigDecimal("0.05"), new BigDecimal("17312.45")));
        assertFalse(OrderRules.onTick(tick, target, new BigDecimal("100.03")));
        assertTrue(OrderRules.onTick(new BigDecimal("0.01"), new BigDecimal("100.03")));
    }
}
