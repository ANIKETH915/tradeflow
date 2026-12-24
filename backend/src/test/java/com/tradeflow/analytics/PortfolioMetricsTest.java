package com.tradeflow.analytics;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

class PortfolioMetricsTest {
    @Test
    void calculatesReturnFromInitialCapital() {
        assertEquals(new BigDecimal("12.50"), PortfolioMetrics.returnPercent(new BigDecimal("112500")));
        assertEquals(new BigDecimal("-10.00"), PortfolioMetrics.returnPercent(new BigDecimal("90000")));
    }

    @Test
    void winRateUsesAllSellsAndIsUndefinedWithoutSells() {
        assertNull(PortfolioMetrics.winRate(0, 0));
        assertEquals(new BigDecimal("33.33"), PortfolioMetrics.winRate(1, 3));
    }

    @Test
    void handlesZeroNetWorthAndRoundsPercentages() {
        assertNull(PortfolioMetrics.percent(BigDecimal.ZERO, BigDecimal.ZERO));
        assertEquals(new BigDecimal("16.67"), PortfolioMetrics.percent(
                BigDecimal.ONE, new BigDecimal("6")));
    }

    @Test
    void quotesCsvTextAndNeutralizesFormulas() {
        assertEquals("\"A,B\"", PortfolioMetrics.csvText("A,B"));
        assertEquals("\"A\"\"B\"", PortfolioMetrics.csvText("A\"B"));
        assertEquals("\"'=1+1\"", PortfolioMetrics.csvText("=1+1"));
        assertEquals("\"' @SUM(A1)\"", PortfolioMetrics.csvText(" @SUM(A1)"));
    }
}
