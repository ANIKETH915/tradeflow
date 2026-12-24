package com.tradeflow.orders;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Locale;

import static com.tradeflow.service.TradingService.MAX_MONEY;
import static com.tradeflow.service.TradingService.MAX_QUANTITY;

/** Validated, normalized terms of one order. Every way of placing or editing an order goes through here. */
record OrderTerms(String symbol, OrderRules.Type type, int quantity, BigDecimal limitPrice,
                  BigDecimal stopPrice, BigDecimal trailAmount, BigDecimal trailPercent,
                  TimeInForce timeInForce, OffsetDateTime expiresAt) {

    /** GTC stays until cancelled, DAY ends at the next 00:00 UTC, GTD ends at the supplied time. */
    enum TimeInForce { GTC, DAY, GTD }

    private static final Duration LONGEST_LIFE = Duration.ofDays(90);
    private static final BigDecimal SMALLEST_TRAIL_PERCENT = new BigDecimal("0.10");
    private static final BigDecimal LARGEST_TRAIL_PERCENT = new BigDecimal("50.00");

    static OrderTerms of(String symbol, String type, BigDecimal quantity, BigDecimal limitPrice,
                         BigDecimal stopPrice, BigDecimal trailAmount, BigDecimal trailPercent,
                         String timeInForce, OffsetDateTime expiresAt, OffsetDateTime now) {
        if (symbol == null || !symbol.matches("[A-Za-z0-9.\\-]{1,16}") || type == null || quantity == null) {
            throw invalid("Invalid order fields");
        }
        OrderRules.Type parsed;
        try {
            parsed = OrderRules.Type.valueOf(type);
        } catch (IllegalArgumentException unknown) {
            throw invalid("Invalid conditional order type");
        }
        boolean needsLimit = parsed == OrderRules.Type.LIMIT_BUY || parsed == OrderRules.Type.LIMIT_SELL
                || parsed == OrderRules.Type.STOP_LIMIT;
        boolean needsStop = parsed == OrderRules.Type.STOP_LOSS || parsed == OrderRules.Type.STOP_LIMIT;
        boolean trailing = parsed == OrderRules.Type.TRAILING_STOP;
        if (needsLimit != (limitPrice != null) || needsStop != (stopPrice != null)
                || trailing != (trailAmount != null ^ trailPercent != null)
                || (!trailing && (trailAmount != null || trailPercent != null))) {
            throw invalid("Invalid order fields");
        }
        BigDecimal limit = price(limitPrice);
        BigDecimal stop = price(stopPrice);
        if (parsed == OrderRules.Type.STOP_LIMIT && limit.compareTo(stop) > 0) {
            throw invalid("Limit price must not be above the stop price");
        }
        BigDecimal percent = null;
        if (trailPercent != null) {
            if (scale(trailPercent) > 2 || trailPercent.compareTo(SMALLEST_TRAIL_PERCENT) < 0
                    || trailPercent.compareTo(LARGEST_TRAIL_PERCENT) > 0) {
                throw invalid("Trailing distance must be between 0.10 and 50.00 percent");
            }
            percent = trailPercent.setScale(2, RoundingMode.UNNECESSARY);
        }
        TimeInForce lifetime;
        try {
            lifetime = timeInForce == null ? TimeInForce.GTC : TimeInForce.valueOf(timeInForce);
        } catch (IllegalArgumentException unknown) {
            throw invalid("Time in force must be GTC, DAY or GTD");
        }
        return new OrderTerms(symbol.toUpperCase(Locale.ROOT), parsed, wholeShares(quantity), limit, stop,
                price(trailAmount), percent, lifetime, expiry(lifetime, expiresAt, now));
    }

    private static int wholeShares(BigDecimal quantity) {
        // Compare magnitude first: expanding an input such as 1e999999999 would exhaust memory.
        if (quantity.signum() <= 0 || quantity.compareTo(BigDecimal.valueOf(MAX_QUANTITY)) > 0) {
            throw invalid("Invalid quantity or target price");
        }
        if (scale(quantity) > 0) {
            throw invalid("Quantity must be a whole number");
        }
        return quantity.intValueExact();
    }

    private static BigDecimal price(BigDecimal value) {
        if (value == null) {
            return null;
        }
        if (value.signum() <= 0 || value.compareTo(MAX_MONEY) > 0 || scale(value) > 2) {
            throw invalid("Invalid quantity or target price");
        }
        return value.setScale(2, RoundingMode.UNNECESSARY);
    }

    /** Decimal places that matter: 100.500 is accepted as two or fewer, 100.501 is not. */
    private static int scale(BigDecimal value) {
        if (value.scale() > 40) {
            return value.scale();
        }
        return value.stripTrailingZeros().scale();
    }

    private static OffsetDateTime expiry(TimeInForce lifetime, OffsetDateTime requested, OffsetDateTime now) {
        if (lifetime == TimeInForce.GTD) {
            if (requested == null || !requested.isAfter(now) || requested.isAfter(now.plus(LONGEST_LIFE))) {
                throw invalid("Expiry must be in the future and within 90 days");
            }
            return requested.withOffsetSameInstant(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
        }
        if (requested != null) {
            throw invalid("Expiry time is only valid with GTD");
        }
        return lifetime == TimeInForce.GTC ? null
                : LocalDate.ofInstant(now.toInstant(), ZoneOffset.UTC).plusDays(1).atStartOfDay()
                        .atOffset(ZoneOffset.UTC);
    }

    /** The price stored as the order's trigger; null for a trailing stop, whose trigger moves. */
    BigDecimal triggerPrice() {
        return switch (type) {
            case LIMIT_BUY, LIMIT_SELL -> limitPrice;
            case STOP_LOSS, STOP_LIMIT -> stopPrice;
            case TRAILING_STOP -> null;
        };
    }

    /**
     * Identifies the original request so a retry returns the same order even after it was edited.
     * A DAY expiry is left out because it is computed, not supplied.
     */
    String fingerprint() {
        return String.join("|", symbol, type.name(), String.valueOf(quantity), String.valueOf(limitPrice),
                String.valueOf(stopPrice), String.valueOf(trailAmount), String.valueOf(trailPercent),
                timeInForce.name(), timeInForce == TimeInForce.GTD ? expiresAt.toInstant().toString() : "-");
    }

    static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
