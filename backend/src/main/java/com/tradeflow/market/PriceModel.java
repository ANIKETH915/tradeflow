package com.tradeflow.market;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * One simulated price step. It is a teaching model, not a forecast.
 *
 * <p>The step is a normal shock scaled by the instrument's volatility. After a large move the next
 * step is likely to be larger too, so calm and busy spells alternate. A very weak pull towards the
 * reference price offsets the slow downward drift of a purely random percentage walk. Every step
 * stays within half a percent of the previous price, on the instrument's tick and above its minimum.
 */
public final class PriceModel {

    /** Hard limit on one step, as a fraction. Published product copy states this figure. */
    public static final BigDecimal MAX_STEP = new BigDecimal("0.005");
    private static final double CLUSTERING = 0.3;
    private static final double REVERSION = 0.0002;

    public record Instrument(BigDecimal price, BigDecimal lastChangePercent, int volatilityBps,
                             BigDecimal tickSize, BigDecimal minimumPrice, BigDecimal referencePrice) {
    }

    private PriceModel() {
    }

    /** @param shock a draw from the standard normal distribution */
    public static BigDecimal next(Instrument instrument, double shock) {
        double typical = instrument.volatilityBps() / 10_000.0;
        double previous = Math.min(3, Math.abs(instrument.lastChangePercent().doubleValue() / 100) / typical);
        double volatility = typical * Math.sqrt(1 - CLUSTERING + CLUSTERING * previous * previous);
        double pull = instrument.referencePrice() == null ? 0 : REVERSION
                * Math.log(instrument.referencePrice().doubleValue() / instrument.price().doubleValue());
        BigDecimal limit = MAX_STEP.multiply(instrument.price());
        BigDecimal change = BigDecimal.valueOf(volatility * shock + pull).multiply(instrument.price())
                .max(limit.negate()).min(limit);
        BigDecimal tick = instrument.tickSize();
        BigDecimal price = instrument.price().add(change)
                .divide(tick, 0, RoundingMode.HALF_UP).multiply(tick);
        // Rounding to a tick may step just past the limit; move back inside it.
        if (price.subtract(instrument.price()).abs().compareTo(limit) > 0) {
            price = price.compareTo(instrument.price()) > 0 ? price.subtract(tick) : price.add(tick);
        }
        boolean overshot = price.subtract(instrument.price()).abs().compareTo(limit) > 0;
        return (overshot ? instrument.price() : price).max(instrument.minimumPrice())
                .setScale(2, RoundingMode.HALF_UP);
    }
}
