package com.tradeflow;

import com.tradeflow.dto.PortfolioResponse;
import com.tradeflow.dto.TradeExecutionResponse;
import com.tradeflow.dto.TradeRequest;
import com.tradeflow.entity.PaperTrade;
import com.tradeflow.orders.ConditionalOrderProcessor;
import com.tradeflow.orders.ConditionalOrderService;
import com.tradeflow.orders.ConditionalOrderService.ExitPlanRequest;
import com.tradeflow.orders.ConditionalOrderService.PlaceRequest;
import com.tradeflow.orders.Order;
import com.tradeflow.security.TokenService;
import com.tradeflow.service.TradingService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.client.RestTestClient;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Shared fixtures. Simulation is enabled so staleness applies; the scheduler is off in this profile. */
@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:tradeflow_engine;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=true", "tradeflow.simulation.seed=42"
})
abstract class EngineTestBase {
    @Autowired protected RestTestClient http;
    @Autowired protected JdbcTemplate jdbc;
    @Autowired protected TokenService tokens;
    @Autowired protected TradingService trading;
    @Autowired protected ConditionalOrderService orders;
    @Autowired protected ConditionalOrderProcessor processor;

    protected UUID account() {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO traders(id, display_name, email, password_hash) VALUES (?, 'T', ?, 'x')",
                id, id + "@example.test");
        jdbc.update("INSERT INTO paper_accounts(trader_id, cash_balance, version) VALUES (?, 100000, 0)", id);
        return id;
    }

    protected String quote(String price) {
        String symbol = "E" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase();
        jdbc.update("INSERT INTO stock_quotes(symbol, company_name, price, last_change_percent) VALUES (?, 'Test', ?, 0)",
                symbol, new BigDecimal(price));
        return symbol;
    }

    protected void price(String symbol, String price) {
        jdbc.update("UPDATE stock_quotes SET price = ?, updated_at = CURRENT_TIMESTAMP WHERE symbol = ?",
                new BigDecimal(price), symbol);
    }

    protected TradeExecutionResponse trade(UUID owner, PaperTrade.Side side, String symbol, int quantity) {
        return trading.execute(owner, new TradeRequest(symbol, quantity, null), side, UUID.randomUUID());
    }

    protected TradeExecutionResponse buy(UUID owner, String symbol, int quantity) {
        return trade(owner, PaperTrade.Side.BUY, symbol, quantity);
    }

    protected Order order(UUID owner, String symbol, String type, int quantity, String limit, String stop) {
        return orders.create(owner, new PlaceRequest(UUID.randomUUID(), symbol, type,
                BigDecimal.valueOf(quantity), money(limit), money(stop), null, null, null, null));
    }

    protected ConditionalOrderService.ExitPlan exitPlan(UUID owner, UUID id, String symbol, int quantity,
                                                        String profit, String stop) {
        return orders.createExitPlan(owner, new ExitPlanRequest(id, symbol, BigDecimal.valueOf(quantity),
                money(profit), money(stop), null, null));
    }

    protected static BigDecimal money(String value) {
        return value == null ? null : new BigDecimal(value);
    }

    protected static void same(String expected, BigDecimal actual) {
        assertEquals(0, new BigDecimal(expected).compareTo(actual), expected + " vs " + actual);
    }

    protected record Reply(HttpStatusCode status, JsonNode body) {
    }

    protected Reply call(UUID owner, HttpMethod method, String path, Object body) {
        var spec = http.method(method).uri("/api/v1" + path).headers(h -> {
            if (owner != null) h.setBearerAuth(tokens.issue(owner));
            h.setContentType(MediaType.APPLICATION_JSON);
        });
        var result = (body != null ? spec.body(body) : spec).exchange().returnResult(JsonNode.class);
        return new Reply(result.getStatus(), result.getResponseBody());
    }

    /** Start every task at the same instant; a business rejection is returned as the exception. */
    protected static List<Object> together(List<Callable<?>> tasks) throws Exception {
        var pool = Executors.newFixedThreadPool(tasks.size());
        var start = new CountDownLatch(1);
        try {
            var futures = tasks.stream().map(task -> pool.submit(() -> {
                start.await();
                try {
                    return (Object) task.call();
                } catch (org.springframework.web.server.ResponseStatusException rejected) {
                    return rejected;
                }
            })).toList();
            start.countDown();
            List<Object> results = new ArrayList<>();
            for (var future : futures) results.add(future.get(30, TimeUnit.SECONDS));
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    /** Recomputes the account from its trade ledger and checks every balance invariant. */
    protected PortfolioResponse reconcile(UUID owner) {
        BigDecimal cash = new BigDecimal("100000.00");
        BigDecimal realized = BigDecimal.ZERO;
        java.util.Map<String, Integer> shares = new java.util.TreeMap<>();
        for (var row : jdbc.queryForList("SELECT * FROM paper_trades WHERE trader_id = ?", owner)) {
            BigDecimal total = (BigDecimal) row.get("total_amount");
            int quantity = (Integer) row.get("quantity");
            boolean bought = row.get("side").equals("BUY");
            cash = bought ? cash.subtract(total) : cash.add(total);
            realized = realized.add((BigDecimal) row.get("realized_pnl"));
            shares.merge((String) row.get("symbol"), bought ? quantity : -quantity, Integer::sum);
        }
        shares.values().removeIf(quantity -> quantity == 0);
        PortfolioResponse p = trading.portfolio(owner);
        assertEquals(0, cash.compareTo(p.cashBalance()), "cash");
        assertEquals(0, realized.compareTo(p.realizedPnl()), "realized");
        java.util.Map<String, Integer> held = new java.util.TreeMap<>();
        BigDecimal value = BigDecimal.ZERO;
        BigDecimal cost = BigDecimal.ZERO;
        for (var h : p.holdings()) {
            held.put(h.symbol(), h.quantity());
            value = value.add(h.currentPrice().multiply(BigDecimal.valueOf(h.quantity())));
            cost = cost.add(h.costBasis());
            assertEquals(h.quantity(), h.availableQuantity() + h.reservedQuantity());
        }
        assertEquals(shares, held);
        assertEquals(0, p.netWorth().compareTo(cash.add(value)), "equity");
        assertEquals(0, p.totalPnl().compareTo(p.netWorth().subtract(new BigDecimal("100000"))), "total P&L");
        assertEquals(0, p.unrealizedPnl().compareTo(value.subtract(cost)), "unrealized");
        assertEquals(0, p.cashBalance().compareTo(p.availableCash().add(p.reservedCash())), "reserved cash");
        assertTrue(p.cashBalance().signum() >= 0);
        return p;
    }

    protected int trades(UUID owner) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM paper_trades WHERE trader_id = ?", Integer.class, owner);
    }
}
