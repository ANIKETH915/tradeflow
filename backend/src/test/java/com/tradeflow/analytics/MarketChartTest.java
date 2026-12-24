package com.tradeflow.analytics;

import com.tradeflow.dto.PriceHistoryResponse;
import com.tradeflow.dto.PricePoint;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

class MarketChartTest {

    private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

    @Test
    void warmsIndicatorsBeforeCroppingTheVisibleRange() {
        List<PricePoint> points = IntStream.range(0, 60)
                .mapToObj(i -> new PricePoint(START.plusSeconds(i * 300L),
                        BigDecimal.valueOf(100L + i)))
                .toList();
        MarketChart.Response response = MarketChart.build(history(points), "1H", "5M",
                START.plusSeconds(60 * 300L));

        assertEquals(12, response.bars().size());
        MarketChart.Bar last = response.bars().get(11);
        assertEquals(0, new BigDecimal("134.5").compareTo(last.sma50()));
        assertEquals(0, new BigDecimal("149.5").compareTo(last.sma20()));
        assertEquals(0, new BigDecimal("149.5").compareTo(last.ema20()));
        assertEquals(0, BigDecimal.valueOf(100).compareTo(last.rsi14()));
        assertFalse(last.forming());
    }

    @Test
    void aggregatesOnlyObservationsAndOmitsEmptyBuckets() {
        List<PricePoint> points = List.of(
                new PricePoint(START, BigDecimal.valueOf(100)),
                new PricePoint(START.plusSeconds(300), BigDecimal.valueOf(110)),
                new PricePoint(START.plusSeconds(600), BigDecimal.valueOf(90)),
                new PricePoint(START.plusSeconds(1800), BigDecimal.valueOf(120))
        );
        MarketChart.Response response = MarketChart.build(history(points), "1D", "15M",
                START.plusSeconds(1810));
        assertEquals(2, response.bars().size());
        MarketChart.Bar first = response.bars().get(0);
        assertEquals(BigDecimal.valueOf(100), first.open());
        assertEquals(BigDecimal.valueOf(110), first.high());
        assertEquals(BigDecimal.valueOf(90), first.low());
        assertEquals(BigDecimal.valueOf(90), first.close());
        assertEquals(3, first.sampleCount());
        assertNull(first.sma20());
        assertTrue(response.bars().get(1).forming());
    }

    @Test
    void excludesFutureObservationsAndRejectsInvalidParameters() {
        List<PricePoint> points = List.of(new PricePoint(START.plusSeconds(60), BigDecimal.TEN));
        assertTrue(MarketChart.build(history(points), "1D", "5M", START).bars().isEmpty());
        assertThrows(IllegalArgumentException.class,
                () -> MarketChart.build(history(points), "1D", "2M", START));
    }

    private static PriceHistoryResponse history(List<PricePoint> points) {
        return new PriceHistoryResponse("AAPL", "INR", "SIMULATED", points);
    }
}
