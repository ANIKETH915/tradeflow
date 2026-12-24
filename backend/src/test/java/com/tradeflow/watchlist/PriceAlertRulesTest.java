package com.tradeflow.watchlist;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

class PriceAlertRulesTest {

    @Test
    void aboveIncludesEquality() {
        BigDecimal target = new BigDecimal("100.00");
        assertTrue(PriceAlertRules.isMet("ABOVE", new BigDecimal("100"), target));
        assertTrue(PriceAlertRules.isMet("ABOVE", new BigDecimal("100.01"), target));
        assertFalse(PriceAlertRules.isMet("ABOVE", new BigDecimal("99.99"), target));
    }

    @Test
    void belowIncludesEquality() {
        BigDecimal target = new BigDecimal("100.00");
        assertTrue(PriceAlertRules.isMet("BELOW", new BigDecimal("100"), target));
        assertTrue(PriceAlertRules.isMet("BELOW", new BigDecimal("99.99"), target));
        assertFalse(PriceAlertRules.isMet("BELOW", new BigDecimal("100.01"), target));
    }

    @Test
    void rejectsUnknownDirection() {
        assertThrows(IllegalArgumentException.class,
                () -> PriceAlertRules.isMet("INVALID", BigDecimal.ONE, BigDecimal.ONE));
    }
}
