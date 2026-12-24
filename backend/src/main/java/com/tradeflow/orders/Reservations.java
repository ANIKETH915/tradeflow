package com.tradeflow.orders;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Cash and shares committed to pending orders.
 *
 * <p>Totals are derived from the pending orders rather than copied onto the account, so leaving
 * PENDING releases a reservation in the same row update and the two can never drift apart.
 * Mutating callers must hold the account lock. An order past its expiry reserves nothing because it
 * can no longer fill. Both legs of an exit plan share one reservation: only one of them can sell.
 */
@Component
public class Reservations {

    private static final UUID NOTHING = new UUID(0, 0);
    private static final String ACTIVE = """
             FROM conditional_orders
            WHERE trader_id = ? AND status = 'PENDING' AND (expires_at IS NULL OR expires_at > ?)
            """;
    private final JdbcTemplate jdbc;

    public Reservations(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** @param excluded reservation key of the order being filled or edited, or null */
    public BigDecimal cash(UUID owner, UUID excluded) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(reserved_cash), 0)" + ACTIVE + " AND id <> ?",
                BigDecimal.class, owner, now(), excluded == null ? NOTHING : excluded).setScale(2);
    }

    /** @param excluded reservation key of the order being filled or edited, or null */
    public int shares(UUID owner, String symbol, UUID excluded) {
        return jdbc.queryForObject("SELECT COALESCE(SUM(reserved), 0) FROM ("
                        + "SELECT MAX(reserved_quantity) AS reserved" + ACTIVE
                        + " AND symbol = ? AND COALESCE(exit_plan_id, id) <> ?"
                        + " GROUP BY COALESCE(exit_plan_id, id)) r",
                Integer.class, owner, now(), symbol, excluded == null ? NOTHING : excluded);
    }

    public Map<String, Integer> sharesBySymbol(UUID owner) {
        Map<String, Integer> result = new HashMap<>();
        jdbc.query("SELECT symbol, MAX(reserved_quantity) AS reserved" + ACTIVE
                        + " GROUP BY symbol, COALESCE(exit_plan_id, id)",
                row -> {
                    result.merge(row.getString("symbol"), row.getInt("reserved"), Integer::sum);
                }, owner, now());
        return result;
    }

    private static OffsetDateTime now() {
        return OffsetDateTime.now(ZoneOffset.UTC);
    }
}
