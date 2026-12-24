package com.tradeflow.analytics;

import com.tradeflow.dto.PriceHistoryResponse;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Builds chart responses from stored observations, never synthetic OHLC or volume. */
public final class MarketChart {

    private MarketChart() {
    }

    public record Bar(
            Instant start,
            BigDecimal open,
            BigDecimal high,
            BigDecimal low,
            BigDecimal close,
            int sampleCount,
            boolean forming,
            BigDecimal sma20,
            BigDecimal sma50,
            BigDecimal ema20,
            BigDecimal rsi14
    ) {
    }

    public record Response(
            String symbol,
            String currency,
            String marketDataMode,
            String range,
            String interval,
            long intervalSeconds,
            Instant asOf,
            List<Bar> bars,
            /* Last recorded close before the window, or the first open when nothing earlier exists. */
            BigDecimal referencePrice,
            BigDecimal changePercent
    ) {
    }

    public static Response build(
            PriceHistoryResponse history, String range, String interval, Instant asOf
    ) {
        Duration window = switch (range) {
            case "1H" -> Duration.ofHours(1);
            case "1D" -> Duration.ofDays(1);
            case "7D" -> Duration.ofDays(7);
            default -> throw new IllegalArgumentException("Invalid range");
        };
        long seconds = switch (interval) {
            case "5M" -> 300;
            case "15M" -> 900;
            case "30M" -> 1800;
            case "1H" -> 3600;
            default -> throw new IllegalArgumentException("Invalid interval");
        };

        List<TechnicalIndicators.PricePoint> observations = history.points().stream()
                .filter(point -> !point.recordedAt().isAfter(asOf))
                .map(point -> new TechnicalIndicators.PricePoint(point.recordedAt(), point.price()))
                .toList();
        List<TechnicalIndicators.Candle> candles = TechnicalIndicators.candles(observations, seconds);

        // Warm up on all retained candles, then crop to the requested display window.
        List<TechnicalIndicators.PricePoint> closes = candles.stream()
                .map(candle -> new TechnicalIndicators.PricePoint(candle.start(), candle.close()))
                .toList();
        Map<Instant, BigDecimal> sma20 = index(TechnicalIndicators.sma(closes, 20));
        Map<Instant, BigDecimal> sma50 = index(TechnicalIndicators.sma(closes, 50));
        Map<Instant, BigDecimal> ema20 = index(TechnicalIndicators.ema(closes, 20));
        Map<Instant, BigDecimal> rsi14 = index(TechnicalIndicators.rsi(closes, 14));
        Instant cutoff = asOf.minus(window);

        List<Bar> bars = candles.stream()
                .filter(candle -> candle.start().plusSeconds(seconds).isAfter(cutoff))
                .map(candle -> new Bar(
                        candle.start(), candle.open(), candle.high(), candle.low(), candle.close(),
                        candle.sampleCount(), candle.start().plusSeconds(seconds).isAfter(asOf),
                        sma20.get(candle.start()), sma50.get(candle.start()),
                        ema20.get(candle.start()), rsi14.get(candle.start())
                ))
                .toList();
        int hidden = candles.size() - bars.size();
        BigDecimal reference = bars.isEmpty() ? null
                : hidden > 0 ? candles.get(hidden - 1).close() : bars.get(0).open();
        return new Response(history.symbol(), history.currency(), history.marketDataMode(),
                range, interval, seconds, asOf, bars, reference,
                reference == null ? null : bars.get(bars.size() - 1).close().subtract(reference)
                        .multiply(BigDecimal.valueOf(100)).divide(reference, 2, RoundingMode.HALF_UP));
    }

    private static Map<Instant, BigDecimal> index(List<TechnicalIndicators.IndicatorPoint> points) {
        return points.stream().collect(Collectors.toMap(
                TechnicalIndicators.IndicatorPoint::time,
                // Prices have two decimals; four keep the lines smooth without a 34-digit payload.
                point -> point.value().setScale(4, RoundingMode.HALF_UP)
        ));
    }
}
