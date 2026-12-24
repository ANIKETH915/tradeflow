package com.tradeflow.orders;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.stream.Stream;

/**
 * Trigger rules, evaluated against recorded simulated quotes only.
 *
 * <p>A limit is a promise about price: the order fills at its limit or better, or not at all. A stop is
 * only a trigger: once reached, the order sells at the next available quote, which can be lower.
 */
public final class OrderRules {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    public enum Type {
        LIMIT_BUY, LIMIT_SELL, STOP_LOSS,
        /** Sell: the stop activates a limit sell, so it may stay open if the price falls past the limit. */
        STOP_LIMIT,
        /** Sell: the stop follows the highest recorded price upwards and never moves down. */
        TRAILING_STOP;

        public boolean isBuy() {
            return this == LIMIT_BUY;
        }

        /** Types understood by the original /conditional-orders contract. */
        public boolean isBasic() {
            return this == LIMIT_BUY || this == LIMIT_SELL || this == STOP_LOSS;
        }
    }

    private OrderRules() {
    }

    /** For a stop-limit this answers whether the stop is reached; the limit is a separate condition. */
    public static boolean isEligible(Type type, BigDecimal current, BigDecimal target) {
        int comparison = current.compareTo(target);
        return switch (type) {
            case LIMIT_BUY, STOP_LOSS, STOP_LIMIT, TRAILING_STOP -> comparison <= 0;
            case LIMIT_SELL -> comparison >= 0;
        };
    }

    /**
     * Exactly one of amount and percent is set. The stop is rounded down to a price the stock can
     * have, so the shown stop is the one that sells.
     */
    public static BigDecimal trailingStop(BigDecimal highest, BigDecimal amount, BigDecimal percent,
                                          BigDecimal tick) {
        BigDecimal stop = amount != null ? highest.subtract(amount)
                : highest.multiply(HUNDRED.subtract(percent)).movePointLeft(2);
        return stop.divideToIntegralValue(tick).multiply(tick).setScale(2, RoundingMode.UNNECESSARY).max(tick);
    }

    /** A quote is always a multiple of the tick, so no other price could ever be met exactly. */
    static boolean onTick(BigDecimal tick, BigDecimal... prices) {
        return Stream.of(prices).allMatch(price -> price == null || price.remainder(tick).signum() == 0);
    }
}
