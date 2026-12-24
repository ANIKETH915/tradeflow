package com.tradeflow.analytics;

import java.math.BigDecimal;
import java.math.MathContext;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * Pure calculations for recorded simulated prices. No I/O or generated prices.
 * Indicators use completed observations supplied by the caller.
 */
public final class TechnicalIndicators {

    private static final MathContext PRECISION = MathContext.DECIMAL128;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal FIFTY = BigDecimal.valueOf(50);
    /** Prices are recorded about every five minutes. A longer wait means the simulator was not running. */
    private static final Duration LONGEST_WAIT = Duration.ofMinutes(15);

    private TechnicalIndicators() {
    }

    public record PricePoint(Instant time, BigDecimal price) {
        public PricePoint {
            Objects.requireNonNull(time, "time");
            Objects.requireNonNull(price, "price");
            if (price.signum() <= 0) {
                throw new IllegalArgumentException("Price must be positive");
            }
        }
    }

    public record Candle(
            Instant start,
            BigDecimal open,
            BigDecimal high,
            BigDecimal low,
            BigDecimal close,
            int sampleCount
    ) {
    }

    public record IndicatorPoint(Instant time, BigDecimal value) {
    }

    /**
     * Aggregate observations into UTC-aligned OHLC buckets.
     * Empty intervals are omitted; the last bucket may still be forming.
     * sampleCount counts observations, not traded volume.
     *
     * <p>A recorded price stays executable until the next one replaces it, so a candle opens at the
     * price in effect when it starts. After a pause in recording it opens at its own first price.
     */
    public static List<Candle> candles(List<PricePoint> observations, long intervalSeconds) {
        if (intervalSeconds < 1 || intervalSeconds > 86_400) {
            throw new IllegalArgumentException("Interval must be between 1 and 86400 seconds");
        }

        List<PricePoint> points = ordered(observations);
        List<Candle> result = new ArrayList<>();
        CandleBuilder current = null;
        PricePoint previous = null;

        for (PricePoint point : points) {
            long epoch = point.time().getEpochSecond();
            long bucket = Math.floorDiv(epoch, intervalSeconds) * intervalSeconds;
            Instant start = Instant.ofEpochSecond(bucket);

            if (current == null || !current.start.equals(start)) {
                if (current != null) {
                    result.add(current.build());
                }
                boolean continuous = previous != null
                        && Duration.between(previous.time(), point.time()).compareTo(LONGEST_WAIT) <= 0;
                current = new CandleBuilder(start, continuous ? previous.price() : point.price());
            }
            current.add(point.price());
            previous = point;
        }

        if (current != null) {
            result.add(current.build());
        }
        return List.copyOf(result);
    }

    /**
     * Simple moving average. First result appears at the period-th observation.
     */
    public static List<IndicatorPoint> sma(List<PricePoint> observations, int period) {
        validatePeriod(period);
        List<PricePoint> points = ordered(observations);
        List<IndicatorPoint> result = new ArrayList<>();
        BigDecimal sum = BigDecimal.ZERO;
        BigDecimal divisor = BigDecimal.valueOf(period);

        for (int index = 0; index < points.size(); index++) {
            sum = sum.add(points.get(index).price());
            if (index >= period) {
                sum = sum.subtract(points.get(index - period).price());
            }
            if (index >= period - 1) {
                result.add(new IndicatorPoint(
                        points.get(index).time(), sum.divide(divisor, PRECISION)
                ));
            }
        }
        return List.copyOf(result);
    }

    /**
     * Exponential moving average, initialized with the first period's SMA.
     */
    public static List<IndicatorPoint> ema(List<PricePoint> observations, int period) {
        validatePeriod(period);
        List<PricePoint> points = ordered(observations);
        if (points.size() < period) {
            return List.of();
        }

        BigDecimal sum = BigDecimal.ZERO;
        for (int index = 0; index < period; index++) {
            sum = sum.add(points.get(index).price());
        }

        BigDecimal average = sum.divide(BigDecimal.valueOf(period), PRECISION);
        BigDecimal alpha = BigDecimal.valueOf(2)
                .divide(BigDecimal.valueOf((long) period + 1), PRECISION);
        List<IndicatorPoint> result = new ArrayList<>();
        result.add(new IndicatorPoint(points.get(period - 1).time(), average));

        for (int index = period; index < points.size(); index++) {
            BigDecimal difference = points.get(index).price().subtract(average, PRECISION);
            average = average.add(alpha.multiply(difference, PRECISION), PRECISION);
            result.add(new IndicatorPoint(points.get(index).time(), average));
        }
        return List.copyOf(result);
    }

    /**
     * Wilder-smoothed RSI. A period needs period + 1 prices.
     * Flat prices return a neutral 50; no losses return 100; no gains return 0.
     */
    public static List<IndicatorPoint> rsi(List<PricePoint> observations, int period) {
        validatePeriod(period);
        List<PricePoint> points = ordered(observations);
        if (points.size() <= period) {
            return List.of();
        }

        BigDecimal gains = BigDecimal.ZERO;
        BigDecimal losses = BigDecimal.ZERO;
        BigDecimal divisor = BigDecimal.valueOf(period);
        BigDecimal weight = BigDecimal.valueOf(period - 1L);

        for (int index = 1; index <= period; index++) {
            BigDecimal change = changeAt(points, index);
            gains = gains.add(change.max(BigDecimal.ZERO));
            losses = losses.add(change.negate().max(BigDecimal.ZERO));
        }

        BigDecimal averageGain = gains.divide(divisor, PRECISION);
        BigDecimal averageLoss = losses.divide(divisor, PRECISION);
        List<IndicatorPoint> result = new ArrayList<>();
        result.add(new IndicatorPoint(
                points.get(period).time(), rsiValue(averageGain, averageLoss)
        ));

        for (int index = period + 1; index < points.size(); index++) {
            BigDecimal change = changeAt(points, index);
            averageGain = smooth(averageGain, change.max(BigDecimal.ZERO), weight, divisor);
            averageLoss = smooth(
                    averageLoss, change.negate().max(BigDecimal.ZERO), weight, divisor
            );
            result.add(new IndicatorPoint(
                    points.get(index).time(), rsiValue(averageGain, averageLoss)
            ));
        }
        return List.copyOf(result);
    }

    private static BigDecimal changeAt(List<PricePoint> points, int index) {
        return points.get(index).price().subtract(points.get(index - 1).price());
    }

    private static BigDecimal smooth(
            BigDecimal previous,
            BigDecimal current,
            BigDecimal weight,
            BigDecimal divisor
    ) {
        return previous.multiply(weight, PRECISION).add(current, PRECISION)
                .divide(divisor, PRECISION);
    }

    private static BigDecimal rsiValue(BigDecimal gain, BigDecimal loss) {
        if (loss.signum() == 0) {
            return gain.signum() == 0 ? FIFTY : HUNDRED;
        }
        if (gain.signum() == 0) {
            return BigDecimal.ZERO;
        }
        return HUNDRED.multiply(gain, PRECISION)
                .divide(gain.add(loss, PRECISION), PRECISION);
    }

    private static void validatePeriod(int period) {
        if (period < 1 || period > 10_000) {
            throw new IllegalArgumentException("Period must be between 1 and 10000");
        }
    }

    private static List<PricePoint> ordered(List<PricePoint> observations) {
        List<PricePoint> points = new ArrayList<>(List.copyOf(observations));
        points.sort(Comparator.comparing(PricePoint::time));

        for (int index = 1; index < points.size(); index++) {
            if (points.get(index - 1).time().equals(points.get(index).time())) {
                throw new IllegalArgumentException("Duplicate observation timestamp");
            }
        }
        return points;
    }

    private static final class CandleBuilder {
        private final Instant start;
        private final BigDecimal open;
        private BigDecimal high;
        private BigDecimal low;
        private BigDecimal close;
        private int count;

        private CandleBuilder(Instant start, BigDecimal open) {
            this.start = start;
            this.open = open;
            this.high = open;
            this.low = open;
            this.close = open;
        }

        private void add(BigDecimal price) {
            high = high.max(price);
            low = low.min(price);
            close = price;
            count++;
        }

        private Candle build() {
            return new Candle(start, open, high, low, close, count);
        }
    }
}
