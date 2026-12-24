package com.tradeflow;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Upgrades synthetic V9 data on a disposable local PostgreSQL (see LocalPostgresCustomizer). */
@EnabledIfEnvironmentVariable(named = "TRADEFLOW_LOCAL_PG_URL",
        matches = "jdbc:postgresql://(127\\.0\\.0\\.1|localhost):\\d+/tradeflow_test[a-z0-9_]*")
class LegacyOrderUpgradeTest {

    private final String schema = "up_" + UUID.randomUUID().toString().replace("-", "");
    private final DriverManagerDataSource source = new DriverManagerDataSource(
            LocalPostgresCustomizer.URL + "?currentSchema=" + schema,
            System.getenv("TRADEFLOW_LOCAL_PG_USER"), System.getenv("TRADEFLOW_LOCAL_PG_PASSWORD"));
    private final JdbcTemplate jdbc = new JdbcTemplate(source);

    private Flyway flyway(String target) {
        return Flyway.configure().dataSource(source).defaultSchema(schema).createSchemas(true)
                .locations("classpath:db/migration", "classpath:db/postgresql").target(target).load();
    }

    private UUID account(String cash) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO traders(id, display_name, email, password_hash) VALUES (?, 'T', ?, 'x')",
                id, id + "@example.test");
        jdbc.update("INSERT INTO paper_accounts(trader_id, cash_balance, version) VALUES (?, ?::numeric, 0)", id, cash);
        return id;
    }

    private UUID pending(UUID owner, String symbol, String type, int quantity, String price, int minute) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO conditional_orders(trader_id, id, symbol, order_type, quantity, target_price, status,"
                        + " created_at) VALUES (?, ?, ?, ?, ?, ?::numeric, 'PENDING', now() - interval '1 day' + ? * interval '1 minute')",
                owner, id, symbol, type, quantity, price, minute);
        return id;
    }

    private Map<String, Object> held(UUID id) {
        return jdbc.queryForMap("SELECT status, reserved_cash::text AS cash, reserved_quantity AS shares"
                + " FROM conditional_orders WHERE id = ?", id);
    }

    private void expect(UUID id, String cash, int shares) {
        assertEquals(Map.of("status", "PENDING", "cash", cash, "shares", shares), held(id));
    }

    @Test
    void existingPendingOrdersReceiveHoldsOldestFirstWithoutOvercommitting() {
        flyway("9").migrate();
        UUID a = account("1000.00");
        jdbc.update("INSERT INTO holdings(id, trader_id, symbol, quantity, cost_basis) VALUES (?, ?, 'AAPL', 10, 500.05)",
                UUID.randomUUID(), a);
        jdbc.update("INSERT INTO paper_trades(id, trader_id, symbol, side, quantity, unit_price, total_amount,"
                + " realized_pnl, executed_at) VALUES (?, ?, 'AAPL', 'BUY', 5, 100.01, 500.05, 0, now())", UUID.randomUUID(), a);
        // Inserted newest first, so the result cannot depend on physical row order.
        UUID third = pending(a, "MSFT", "LIMIT_BUY", 4, "100.00", 30);   // 400.00 fits after the first
        UUID second = pending(a, "AAPL", "LIMIT_BUY", 7, "100.00", 20);  // 700.00 does not fit
        UUID first = pending(a, "AAPL", "LIMIT_BUY", 3, "199.99", 10);   // 599.97 fits
        UUID sellSecond = pending(a, "AAPL", "LIMIT_SELL", 4, "150.00", 50);  // only 3 shares left
        UUID sellFirst = pending(a, "AAPL", "STOP_LOSS", 7, "80.00", 40);
        UUID sellThird = pending(a, "AAPL", "LIMIT_SELL", 3, "160.00", 60);
        UUID noShares = pending(a, "TSLA", "STOP_LOSS", 1, "80.00", 70);
        UUID b = account("0.00");
        UUID broke = pending(b, "AAPL", "LIMIT_BUY", 1_000_000, "99999999999999.99", 10);
        UUID done = pending(b, "AAPL", "LIMIT_BUY", 1, "1.00", 11);
        jdbc.update("UPDATE conditional_orders SET status = 'CANCELLED', completed_at = now() WHERE id = ?", done);

        var before = snapshot();
        Flyway latest = flyway("latest");
        latest.migrate();
        latest.validate();
        assertEquals(before, snapshot());

        expect(first, "599.97", 0);
        expect(second, "0.00", 0);
        expect(third, "400.00", 0);
        expect(sellFirst, "0.00", 7);
        expect(sellSecond, "0.00", 0);
        expect(sellThird, "0.00", 3);
        expect(noShares, "0.00", 0);
        expect(broke, "0.00", 0);
        assertEquals("CANCELLED", held(done).get("status"));
        assertTrue(jdbc.queryForObject("SELECT bool_and(a.cash_balance >= (SELECT COALESCE(SUM(o.reserved_cash), 0)"
                + " FROM conditional_orders o WHERE o.trader_id = a.trader_id)) FROM paper_accounts a", Boolean.class));
        assertEquals(0, latest.migrate().migrationsExecuted);
        jdbc.execute("DROP SCHEMA " + schema + " CASCADE");
    }

    @Test
    void holdsAlreadyTakenByNewerOrdersAreRespected() {
        // A database that ran V10 to V12 for a while before V13.
        flyway("12").migrate();
        UUID a = account("1000.00");
        jdbc.update("INSERT INTO holdings(id, trader_id, symbol, quantity, cost_basis) VALUES (?, ?, 'AAPL', 10, 500)",
                UUID.randomUUID(), a);
        UUID old = pending(a, "AAPL", "LIMIT_BUY", 5, "100.00", 1);
        UUID oldSell = pending(a, "AAPL", "LIMIT_SELL", 6, "150.00", 2);
        UUID smallSell = pending(a, "AAPL", "LIMIT_SELL", 5, "150.00", 3);
        UUID newer = pending(a, "AAPL", "LIMIT_BUY", 6, "100.00", 100);
        jdbc.update("UPDATE conditional_orders SET reserved_cash = 600 WHERE id = ?", newer);
        UUID plan = UUID.randomUUID();
        for (UUID leg : List.of(pending(a, "AAPL", "LIMIT_SELL", 5, "200.00", 101),
                pending(a, "AAPL", "STOP_LOSS", 5, "50.00", 101))) {
            jdbc.update("UPDATE conditional_orders SET reserved_quantity = 5, exit_plan_id = ? WHERE id = ?", plan, leg);
        }
        flyway("latest").migrate();
        expect(newer, "600.00", 0);
        expect(old, "0.00", 0);        // only 400.00 is left
        expect(oldSell, "0.00", 0);    // the plan's two legs hold five shares once
        expect(smallSell, "0.00", 5);
        jdbc.execute("DROP SCHEMA " + schema + " CASCADE");
    }

    private Map<String, Object> snapshot() {
        Map<String, Object> rows = new LinkedHashMap<>();
        rows.put("accounts", jdbc.queryForList("SELECT * FROM paper_accounts ORDER BY trader_id").toString());
        rows.put("holdings", jdbc.queryForList("SELECT * FROM holdings ORDER BY id").toString());
        rows.put("trades", jdbc.queryForList("SELECT * FROM paper_trades ORDER BY id").toString());
        rows.put("orders", jdbc.queryForList("SELECT trader_id, id, symbol, order_type, quantity, target_price, status,"
                + " created_at, completed_at FROM conditional_orders ORDER BY id").toString());
        rows.put("prices", jdbc.queryForList("SELECT symbol, price FROM stock_quotes ORDER BY symbol").toString());
        return rows;
    }
}
