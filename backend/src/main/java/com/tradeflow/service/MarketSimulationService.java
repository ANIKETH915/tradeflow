package com.tradeflow.service;

import com.tradeflow.market.PriceModel;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.SplittableRandom;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class MarketSimulationService {

    private static final Duration HISTORY = Duration.ofDays(7);
    /** Absorbs timer jitter, so a five-minute market does not slip to six when a poll fires early. */
    private static final Duration TIMER_TOLERANCE = Duration.ofSeconds(5);
    private static final BigDecimal ONE_HUNDRED = BigDecimal.valueOf(100);

    private final JdbcTemplate jdbc;
    private final Duration interval;
    private final Long seed;

    /** @param seed makes prices repeatable for tests; leave it empty for a normal market */
    public MarketSimulationService(JdbcTemplate jdbc,
                                   @Value("${tradeflow.simulation.interval-seconds:300}") long intervalSeconds,
                                   @Value("${tradeflow.simulation.seed:#{null}}") Long seed) {
        if (intervalSeconds < 60 || intervalSeconds > 3600) {
            throw new IllegalArgumentException("Simulation interval must be 60 to 3600 seconds");
        }
        this.jdbc = jdbc;
        this.interval = Duration.ofSeconds(intervalSeconds);
        this.seed = seed;
    }

    /**
     * Take one step for every quote that is due, with its history, alerts and trailing stops, in one
     * transaction. After downtime a quote takes a single step; missed steps are never invented.
     */
    @Transactional
    public int advance(Instant now) {
        OffsetDateTime recordedAt = now.atOffset(ZoneOffset.UTC);
        // An overlapping instance waits here, then re-checks updated_at and finds nothing due.
        List<Quote> quotes = jdbc.query("""
                SELECT symbol, price, last_change_percent, volatility_bps, tick_size, min_price,
                       reference_price
                FROM stock_quotes
                WHERE updated_at <= ?
                ORDER BY symbol
                FOR UPDATE
                """, (row, index) -> new Quote(row.getString("symbol"), new PriceModel.Instrument(
                        row.getBigDecimal("price"), row.getBigDecimal("last_change_percent"),
                        row.getInt("volatility_bps"), row.getBigDecimal("tick_size"),
                        row.getBigDecimal("min_price"), row.getBigDecimal("reference_price"))),
                recordedAt.minus(interval).plus(TIMER_TOLERANCE));
        if (quotes.isEmpty()) {
            return 0;
        }

        List<Object[]> updates = new ArrayList<>();
        List<Object[]> observations = new ArrayList<>();
        List<Object[]> alerts = new ArrayList<>();
        List<Object[]> trailingStops = new ArrayList<>();
        for (Quote quote : quotes) {
            BigDecimal before = quote.instrument().price();
            BigDecimal price = PriceModel.next(quote.instrument(), shock(quote.symbol(), now));
            BigDecimal change = price.subtract(before).multiply(ONE_HUNDRED)
                    .divide(before, 4, RoundingMode.HALF_UP);
            updates.add(new Object[]{price, change, recordedAt, quote.symbol()});
            observations.add(new Object[]{quote.symbol(), recordedAt, price});
            alerts.add(new Object[]{recordedAt, price, quote.symbol(), price, price});
            BigDecimal tick = quote.instrument().tickSize();
            trailingStops.add(new Object[]{price, price, tick, price, tick, tick, quote.symbol(), price});
        }
        jdbc.batchUpdate("""
                UPDATE stock_quotes SET price = ?, last_change_percent = ?, updated_at = ?
                WHERE symbol = ?
                """, updates);
        jdbc.batchUpdate("""
                INSERT INTO market_price_history (symbol, recorded_at, price) VALUES (?, ?, ?)
                """, observations);
        jdbc.batchUpdate("""
                UPDATE price_alerts
                SET triggered_at = ?, triggered_price = ?
                WHERE symbol = ? AND triggered_at IS NULL
                  AND ((direction = 'ABOVE' AND target_price <= ?)
                    OR (direction = 'BELOW' AND target_price >= ?))
                """, alerts);
        // Same rule as OrderRules.trailingStop, applied here so that no recorded high is ever missed.
        jdbc.batchUpdate("""
                UPDATE conditional_orders
                SET high_water_price = ?,
                    target_price = GREATEST(target_price, CASE
                        WHEN trail_amount IS NOT NULL
                        THEN FLOOR((CAST(? AS NUMERIC(19, 2)) - trail_amount) / CAST(? AS NUMERIC(19, 2)))
                        ELSE FLOOR(CAST(? AS NUMERIC(19, 2)) * (100 - trail_percent)
                            / (100 * CAST(? AS NUMERIC(19, 2)))) END * CAST(? AS NUMERIC(19, 2)))
                WHERE symbol = ? AND status = 'PENDING' AND order_type = 'TRAILING_STOP'
                  AND high_water_price < ?
                """, trailingStops);
        jdbc.update("DELETE FROM market_price_history WHERE recorded_at < ?", recordedAt.minus(HISTORY));
        return quotes.size();
    }

    private double shock(String symbol, Instant now) {
        return seed == null ? ThreadLocalRandom.current().nextGaussian()
                : new SplittableRandom(31 * (31 * seed + symbol.hashCode()) + now.getEpochSecond())
                        .nextGaussian();
    }

    private record Quote(String symbol, PriceModel.Instrument instrument) {
    }
}
