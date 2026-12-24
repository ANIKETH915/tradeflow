package com.tradeflow.analytics;

import com.tradeflow.analytics.TechnicalIndicators.PricePoint;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class TechnicalIndicatorsTest {

    private static final Instant START = Instant.parse("2026-01-01T09:00:00Z");

    private static PricePoint point(long seconds, String price) {
        return new PricePoint(START.plusSeconds(seconds), new BigDecimal(price));
    }

    private static List<PricePoint> series(String... prices) {
        List<PricePoint> points = new ArrayList<>();
        for (int index = 0; index < prices.length; index++) {
            points.add(point(index * 60L, prices[index]));
        }
        return points;
    }

    private static void money(String expected, BigDecimal actual) {
        assertEquals(0, new BigDecimal(expected).compareTo(actual));
    }

    @Test
    void aggregatesUnsortedPricesWithoutFillingGaps() {
        var input = List.of(point(45, "98"), point(0, "100"), point(20, "105"),
                point(55, "102"), point(180, "110"));
        var candles = TechnicalIndicators.candles(input, 60);

        assertEquals(2, candles.size());
        var first = candles.get(0);
        assertEquals(START, first.start());
        money("100", first.open());
        money("105", first.high());
        money("98", first.low());
        money("102", first.close());
        assertEquals(4, first.sampleCount());
        assertEquals(START.plusSeconds(180), candles.get(1).start());
        money("110", candles.get(1).close());
    }

    @Test
    void observationAtBoundaryStartsNextCandle() {
        var candles = TechnicalIndicators.candles(
                List.of(point(59, "100"), point(60, "101")), 60
        );
        assertEquals(2, candles.size());
        assertEquals(START.plusSeconds(60), candles.get(1).start());
    }

    @Test
    void candleOpensAtThePriceInEffectUnlessRecordingPaused() {
        var candles = TechnicalIndicators.candles(List.of(
                point(0, "100"), point(300, "101"), point(600, "99"), point(2000, "120")), 300);
        assertEquals(4, candles.size());
        money("100", candles.get(0).open());
        money("100", candles.get(1).open());
        money("101", candles.get(1).high());
        money("101", candles.get(2).open());
        money("99", candles.get(2).low());
        assertEquals(1, candles.get(2).sampleCount());
        money("120", candles.get(3).open());
    }

    @Test
    void smaUsesRollingWindowAndCorrectTimestamp() {
        var values = TechnicalIndicators.sma(series("10", "20", "30", "40"), 3);
        assertEquals(2, values.size());
        assertEquals(START.plusSeconds(120), values.get(0).time());
        money("20", values.get(0).value());
        money("30", values.get(1).value());
    }

    @Test
    void emaUsesSmaSeedAndWeightedUpdate() {
        var values = TechnicalIndicators.ema(series("10", "20", "30", "50"), 3);
        assertEquals(2, values.size());
        money("20", values.get(0).value());
        money("35", values.get(1).value());
    }

    @Test
    void rsiHandlesIncreasingDecreasingAndFlatPrices() {
        money("100", TechnicalIndicators.rsi(series("10", "11", "12"), 2).get(0).value());
        money("0", TechnicalIndicators.rsi(series("12", "11", "10"), 2).get(0).value());
        money("50", TechnicalIndicators.rsi(series("10", "10", "10"), 2).get(0).value());
    }

    @Test
    void rsiUsesWilderSmoothing() {
        var values = TechnicalIndicators.rsi(series("10", "12", "11", "13"), 2);
        assertEquals(2, values.size());
        assertEquals(START.plusSeconds(120), values.get(0).time());
        assertEquals(66.6666667, values.get(0).value().doubleValue(), 0.000001);
        assertEquals(85.7142857, values.get(1).value().doubleValue(), 0.000001);
    }

    @Test
    void insufficientHistoryReturnsNoIndicatorRatherThanZero() {
        var points = series("10", "20");
        assertTrue(TechnicalIndicators.sma(points, 3).isEmpty());
        assertTrue(TechnicalIndicators.ema(points, 3).isEmpty());
        assertTrue(TechnicalIndicators.rsi(points, 2).isEmpty());
        assertTrue(TechnicalIndicators.candles(List.of(), 60).isEmpty());
    }

    @Test
    void invalidPricesIntervalsPeriodsAndDuplicateTimesAreRejected() {
        assertThrows(IllegalArgumentException.class, () -> point(0, "0"));
        assertThrows(IllegalArgumentException.class,
                () -> TechnicalIndicators.candles(List.of(), 0));
        assertThrows(IllegalArgumentException.class,
                () -> TechnicalIndicators.sma(List.of(), 0));
        assertThrows(IllegalArgumentException.class,
                () -> TechnicalIndicators.ema(List.of(), 10001));
        assertThrows(IllegalArgumentException.class,
                () -> TechnicalIndicators.rsi(List.of(point(0, "10"), point(0, "11")), 2));
    }

    @Test
    void doesNotModifyInputAndReturnsImmutableResults() {
        var points = new ArrayList<>(List.of(point(60, "20"), point(0, "10")));
        var result = TechnicalIndicators.sma(points, 1);
        assertEquals(START.plusSeconds(60), points.get(0).time());
        assertEquals(START, result.get(0).time());
        assertThrows(UnsupportedOperationException.class, result::clear);
    }
}
