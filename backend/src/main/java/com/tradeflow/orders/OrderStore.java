package com.tradeflow.orders;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** SQL for conditional orders. Every status change is guarded by {@code status = 'PENDING'}. */
@Repository
class OrderStore {

    /** Filter for every order that has left PENDING; no order is stored with this status. */
    static final String COMPLETED = "COMPLETED";
    private static final BigDecimal NO_CASH = new BigDecimal("0.00");
    // Named columns: a cached "SELECT *" plan fails once when a later migration adds a column.
    private static final String SELECT = """
            SELECT id, symbol, order_type, quantity, target_price, status, created_at, completed_at,
                   trade_id, execution_price, rejection_reason, limit_price, trail_amount, trail_percent,
                   high_water_price, triggered_at, time_in_force, expires_at, exit_plan_id,
                   reserved_cash, reserved_quantity
            FROM conditional_orders
            """;
    private static final String PENDING = " WHERE trader_id = ? AND id = ? AND status = 'PENDING'";
    private final JdbcTemplate jdbc;

    OrderStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Order find(UUID owner, UUID id) {
        return one(SELECT + "WHERE trader_id = ? AND id = ?", owner, id);
    }

    /** Locks the row, so neither another instance nor the price step can change it until commit. */
    Order lock(UUID owner, UUID id) {
        return one(SELECT + "WHERE trader_id = ? AND id = ? FOR UPDATE", owner, id);
    }

    String fingerprint(UUID owner, UUID id) {
        return jdbc.queryForObject(
                "SELECT request_fingerprint FROM conditional_orders WHERE trader_id = ? AND id = ?",
                String.class, owner, id);
    }

    int pendingCount(UUID owner) {
        return jdbc.queryForObject(
                "SELECT COUNT(*) FROM conditional_orders WHERE trader_id = ? AND status = 'PENDING'",
                Integer.class, owner);
    }

    /** The original list: pending first, newest first, at most 100 of the types that client knows. */
    List<Order> basicList(UUID owner) {
        return jdbc.query(SELECT + """
                WHERE trader_id = ? AND order_type IN ('LIMIT_BUY', 'LIMIT_SELL', 'STOP_LOSS')
                ORDER BY CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, created_at DESC, id
                LIMIT 100
                """, OrderStore::map, owner);
    }

    record Page(List<Order> items, long total) {
    }

    Page page(UUID owner, String status, String symbol, int page, int size) {
        StringBuilder where = new StringBuilder("WHERE trader_id = ?");
        List<Object> values = new ArrayList<>(List.of(owner));
        if (COMPLETED.equals(status)) {
            where.append(" AND status <> 'PENDING'");
        } else if (status != null) {
            where.append(" AND status = ?");
            values.add(status);
        }
        if (symbol != null) {
            where.append(" AND symbol = ?");
            values.add(symbol);
        }
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM conditional_orders " + where, Long.class, values.toArray());
        values.add(size);
        values.add((long) page * size);
        return new Page(jdbc.query(SELECT + where + " ORDER BY created_at DESC, id LIMIT ? OFFSET ?",
                OrderStore::map, values.toArray()), total);
    }

    void insert(UUID owner, UUID id, OrderTerms terms, BigDecimal trigger, BigDecimal highWater,
                UUID exitPlanId, boolean reserve, OffsetDateTime now) {
        boolean buy = terms.type().isBuy();
        jdbc.update("""
                INSERT INTO conditional_orders
                    (trader_id, id, symbol, order_type, quantity, target_price, status, created_at,
                     limit_price, trail_amount, trail_percent, high_water_price, time_in_force,
                     expires_at, exit_plan_id, request_fingerprint, reserved_cash, reserved_quantity)
                VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, owner, id, terms.symbol(), terms.type().name(), terms.quantity(), trigger, now,
                stopLimit(terms), terms.trailAmount(), terms.trailPercent(), highWater,
                terms.timeInForce().name(), terms.expiresAt(), exitPlanId, terms.fingerprint(),
                reserve && buy ? cost(terms) : NO_CASH, reserve && !buy ? terms.quantity() : 0);
    }

    void amend(UUID owner, UUID id, OrderTerms terms, BigDecimal trigger) {
        boolean buy = terms.type().isBuy();
        requireOne(jdbc.update("""
                UPDATE conditional_orders
                SET quantity = ?, target_price = ?, limit_price = ?, trail_amount = ?, trail_percent = ?,
                    time_in_force = ?, expires_at = ?, reserved_cash = ?, reserved_quantity = ?
                """ + PENDING, terms.quantity(), trigger, stopLimit(terms), terms.trailAmount(),
                terms.trailPercent(), terms.timeInForce().name(), terms.expiresAt(),
                buy ? cost(terms) : NO_CASH, buy ? 0 : terms.quantity(), owner, id));
    }

    void raiseTrailingStop(UUID owner, UUID id, BigDecimal highWater, BigDecimal stop) {
        requireOne(jdbc.update("UPDATE conditional_orders SET high_water_price = ?, target_price = ?"
                + PENDING, highWater, stop, owner, id));
    }

    void markTriggered(UUID owner, UUID id, OffsetDateTime now) {
        requireOne(jdbc.update("UPDATE conditional_orders SET triggered_at = ?" + PENDING, now, owner, id));
    }

    void fill(UUID owner, UUID id, UUID tradeId, BigDecimal price, OffsetDateTime now) {
        requireOne(jdbc.update("UPDATE conditional_orders SET status = 'FILLED', completed_at = ?, "
                + "trade_id = ?, execution_price = ?" + PENDING, now, tradeId, price, owner, id));
    }

    void reject(UUID owner, UUID id, String reason, OffsetDateTime now) {
        requireOne(jdbc.update("UPDATE conditional_orders SET status = 'REJECTED', completed_at = ?, "
                + "rejection_reason = ?" + PENDING, now, reason, owner, id));
    }

    /** @param status CANCELLED or EXPIRED */
    void close(UUID owner, UUID id, String status, OffsetDateTime now) {
        requireOne(jdbc.update("UPDATE conditional_orders SET status = ?, completed_at = ?" + PENDING,
                status, now, owner, id));
    }

    static UUID takeProfitId(UUID exitPlanId) {
        return UUID.nameUUIDFromBytes((exitPlanId + ":TAKE_PROFIT").getBytes(StandardCharsets.UTF_8));
    }

    static UUID stopLossId(UUID exitPlanId) {
        return UUID.nameUUIDFromBytes((exitPlanId + ":STOP_LOSS").getBytes(StandardCharsets.UTF_8));
    }

    /** The most a limit buy can cost, because it never fills above its limit. */
    static BigDecimal cost(OrderTerms terms) {
        return terms.limitPrice().multiply(BigDecimal.valueOf(terms.quantity()));
    }

    /** Only a stop-limit has a second price; for plain limits the trigger already is the limit. */
    private static BigDecimal stopLimit(OrderTerms terms) {
        return terms.type() == OrderRules.Type.STOP_LIMIT ? terms.limitPrice() : null;
    }

    private Order one(String sql, UUID owner, UUID id) {
        List<Order> orders = jdbc.query(sql, OrderStore::map, owner, id);
        return orders.isEmpty() ? null : orders.get(0);
    }

    private static Order map(ResultSet row, int index) throws SQLException {
        OrderRules.Type type = OrderRules.Type.valueOf(row.getString("order_type"));
        BigDecimal trigger = row.getBigDecimal("target_price");
        String status = row.getString("status");
        boolean pending = status.equals("PENDING");
        boolean limitOnly = type == OrderRules.Type.LIMIT_BUY || type == OrderRules.Type.LIMIT_SELL;
        return new Order(row.getObject("id", UUID.class), row.getString("symbol"), type,
                row.getInt("quantity"), trigger, status,
                row.getObject("created_at", OffsetDateTime.class),
                row.getObject("completed_at", OffsetDateTime.class),
                row.getObject("trade_id", UUID.class), row.getBigDecimal("execution_price"),
                row.getString("rejection_reason"),
                limitOnly ? trigger : row.getBigDecimal("limit_price"), limitOnly ? null : trigger,
                row.getBigDecimal("trail_amount"), row.getBigDecimal("trail_percent"),
                row.getBigDecimal("high_water_price"), row.getObject("triggered_at", OffsetDateTime.class),
                row.getString("time_in_force"), row.getObject("expires_at", OffsetDateTime.class),
                row.getObject("exit_plan_id", UUID.class),
                pending ? row.getBigDecimal("reserved_cash") : NO_CASH,
                pending ? row.getInt("reserved_quantity") : 0);
    }

    private static void requireOne(int rows) {
        if (rows != 1) {
            throw new IllegalStateException("Conditional order transition failed");
        }
    }
}
