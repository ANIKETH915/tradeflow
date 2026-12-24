package com.tradeflow.analytics;

import com.tradeflow.analytics.TechnicalIndicators.PricePoint;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ResearchMetricsTest {
    private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

    @Test
    void buyHoldExecutesAtNextObservedPriceAndMatchesBenchmark() {
        var result = BacktestEngine.run(prices(100, 120, 90),
                BacktestEngine.Strategy.BUY_HOLD, BigDecimal.valueOf(1000));
        assertEquals("COMPLETE", result.status());
        assertEquals(1, result.fills().size());
        assertEquals(8, result.fills().get(0).quantity());
        assertEquals(START.plusSeconds(300), result.fills().get(0).time());
        assertEquals(0, BigDecimal.valueOf(760).compareTo(result.finalEquity()));
        assertEquals(result.returnPercent(), result.benchmarkReturnPercent());
    }

    @Test
    void insufficientHistoryDoesNotInventResults() {
        var result = BacktestEngine.run(prices(100, 101),
                BacktestEngine.Strategy.SMA_CROSSOVER, BigDecimal.valueOf(1000));
        assertEquals("INSUFFICIENT_DATA", result.status());
        assertNull(result.finalEquity());
        assertTrue(result.equity().isEmpty());
        assertTrue(result.fills().isEmpty());
    }

    @Test
    void smaCrossoverUsesNextObservationNotSignalPrice() {
        int[] sequence = new int[23];
        java.util.Arrays.fill(sequence, 100);
        sequence[20] = 120;
        sequence[21] = 150;
        sequence[22] = 140;
        var result = BacktestEngine.run(prices(sequence),
                BacktestEngine.Strategy.SMA_CROSSOVER, BigDecimal.valueOf(1000));
        assertEquals(1, result.fills().size());
        var fill = result.fills().get(0);
        assertEquals(START.plusSeconds(21 * 300L), fill.time());
        assertEquals(BigDecimal.valueOf(150), fill.price());
        assertEquals(6, fill.quantity());
        assertEquals(0, BigDecimal.valueOf(940).compareTo(result.finalEquity()));
    }

    @Test
    void rsiTradesOnlyAfterWarmupAndNeverSpendsMoreThanCapital() {
        int[] sequence = new int[17];
        for (int i = 0; i < sequence.length; i++) sequence[i] = 100 - i;
        var result = BacktestEngine.run(prices(sequence),
                BacktestEngine.Strategy.RSI, BigDecimal.valueOf(1000));
        assertEquals(1, result.fills().size());
        assertEquals(START.plusSeconds(15 * 300L), result.fills().get(0).time());
        assertEquals(11, result.fills().get(0).quantity());
        assertEquals(0, BigDecimal.valueOf(989).compareTo(result.finalEquity()));
    }

    @Test
    void riskUsesObservedPeakAndExcludesLongGaps() {
        var result = RiskMetrics.calculate(List.of(
                point(0, 100), point(300, 120), point(3600, 90)));
        assertEquals(25, result.maxDrawdownPercent(), 0.00001);
        assertEquals(1, result.comparableReturns());
        assertNull(result.volatilityPercent());
        assertNull(result.sharpePerSample());
        assertNull(RiskMetrics.score(20, result));
    }

    @Test
    void constantEquityHasZeroVolatilityAndUndefinedSharpe() {
        List<RiskMetrics.Point> points = new ArrayList<>();
        for (int i = 0; i < 13; i++) points.add(point(i * 300L, 100));
        var result = RiskMetrics.calculate(points);
        assertEquals(12, result.comparableReturns());
        assertEquals(0, result.volatilityPercent(), 0.00001);
        assertNull(result.sharpePerSample());
        assertEquals(20, RiskMetrics.score(50, result), 0.00001);
    }

    @Test
    void varyingReturnsProduceFiniteVolatilityAndSharpe() {
        List<RiskMetrics.Point> points = new ArrayList<>();
        for (int i = 0; i < 13; i++) points.add(point(i * 300L, 100 + i % 2));
        var result = RiskMetrics.calculate(points);
        assertTrue(result.volatilityPercent() > 0);
        assertTrue(Double.isFinite(result.sharpePerSample()));
        assertTrue(RiskMetrics.score(50, result) <= 100);
    }

    @Test
    void riskAllowsStrictlyOrderedSubSecondSamplesAndSmaTouchDoesNotRefireBuy() {
        var subSecond = RiskMetrics.calculate(List.of(
                new RiskMetrics.Point(START, BigDecimal.valueOf(100)),
                new RiskMetrics.Point(START.plusMillis(250), BigDecimal.valueOf(101))));
        assertEquals(2, subSecond.samples());
        assertEquals(0, subSecond.comparableReturns());

        // Fast crosses above slow (+1), settles at equality (fast==slow==120), then rises (125).
        // Equality touch must not emit a duplicate BUY signal.
        var noTouchDup = BacktestEngine.run(prices(new int[]{
                100,100,100,100,100, 100,100,100,100,100,
                100,100,100,100,100, 100,100,100,100,100,
                120,120,120,120,120, 120,120,120,120,120,
                120,120,120,120,120, 120,120,120,120,120, 125
        }), BacktestEngine.Strategy.SMA_CROSSOVER, BigDecimal.valueOf(1000));
        // Even with fast==slow (120==120) at index 39 followed by 125 at index 40, no second BUY occurs
        assertEquals(1, noTouchDup.fills().stream().filter(f -> "BUY".equals(f.side())).count());
    }

    private RiskMetrics.Point point(long seconds, int value) {
        return new RiskMetrics.Point(START.plusSeconds(seconds), BigDecimal.valueOf(value));
    }

    private List<PricePoint> prices(int... values) {
        List<PricePoint> points = new ArrayList<>();
        for (int i = 0; i < values.length; i++) {
            points.add(new PricePoint(START.plusSeconds(i * 300L), BigDecimal.valueOf(values[i])));
        }
        return points;
    }
}
