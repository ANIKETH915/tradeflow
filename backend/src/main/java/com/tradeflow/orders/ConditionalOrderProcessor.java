package com.tradeflow.orders;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

/** Finds orders the current quotes can fill, plus orders that have expired. */
@Service
public class ConditionalOrderProcessor {

    private static final Logger LOG = LoggerFactory.getLogger(ConditionalOrderProcessor.class);
    private static final int BATCH = 100;
    private static final int MAX_BATCHES = 50;
    private static final Key START = new Key(new UUID(0, 0), new UUID(0, 0),
            Instant.EPOCH.atOffset(ZoneOffset.UTC));
    private final JdbcTemplate jdbc;
    private final ConditionalOrderService orders;

    public ConditionalOrderProcessor(JdbcTemplate jdbc, ConditionalOrderService orders) {
        this.jdbc = jdbc;
        this.orders = orders;
    }

    /**
     * Runs after the price step commits, oldest order first, one transaction per order.
     * The cursor always moves forward, so an order that keeps failing cannot hold up the rest.
     */
    public int processPending() {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        int completed = 0;
        Key last = START;
        for (int batch = 0; batch < MAX_BATCHES; batch++) {
            List<Key> eligible = eligibleAfter(last, now);
            for (Key key : eligible) {
                try {
                    if (orders.evaluate(key.owner(), key.id())) {
                        completed++;
                    }
                } catch (RuntimeException failure) {
                    // The order stays pending and is looked at again in the next cycle.
                    LOG.warn("Conditional order evaluation rolled back: {}", failure.getClass().getSimpleName());
                }
            }
            if (eligible.size() < BATCH) {
                break;
            }
            last = eligible.get(eligible.size() - 1);
        }
        return completed;
    }

    private List<Key> eligibleAfter(Key last, OffsetDateTime now) {
        return jdbc.query("""
                SELECT o.trader_id, o.id, o.created_at FROM conditional_orders o
                JOIN stock_quotes q ON q.symbol = o.symbol
                WHERE o.status = 'PENDING'
                  AND (o.expires_at <= ?
                    OR (o.order_type IN ('LIMIT_BUY', 'STOP_LOSS', 'TRAILING_STOP')
                        AND q.price <= o.target_price)
                    OR (o.order_type = 'LIMIT_SELL' AND q.price >= o.target_price)
                    OR (o.order_type = 'STOP_LIMIT' AND o.triggered_at IS NULL
                        AND q.price <= o.target_price)
                    OR (o.order_type = 'STOP_LIMIT' AND o.triggered_at IS NOT NULL
                        AND q.price >= o.limit_price))
                  AND (o.created_at, o.trader_id, o.id) > (?, ?, ?)
                ORDER BY o.created_at, o.trader_id, o.id LIMIT ?
                """, (row, index) -> new Key(row.getObject("trader_id", UUID.class),
                        row.getObject("id", UUID.class), row.getObject("created_at", OffsetDateTime.class)),
                now, last.createdAt(), last.owner(), last.id(), BATCH);
    }

    private record Key(UUID owner, UUID id, OffsetDateTime createdAt) {
    }
}
