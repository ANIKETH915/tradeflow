package com.tradeflow;

import tools.jackson.databind.JsonNode;
import com.tradeflow.orders.ConditionalOrderProcessor;
import com.tradeflow.orders.ConditionalOrderService;
import com.tradeflow.repository.TraderRepository;
import com.tradeflow.security.TokenService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.client.RestTestClient;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:tradeflow_orders;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=false"
})
class ConditionalOrdersTest {

    private static final String ROOT = "/conditional-orders";
    @Autowired private RestTestClient http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TokenService tokens;
    @Autowired private TraderRepository traders;
    @Autowired private ConditionalOrderProcessor processor;
    @Autowired private ConditionalOrderService orders;

    @Test
    void requiresAuthenticationAndIsolatesOwners() {
        assertTrue(call(null, HttpMethod.GET, ROOT, null).getStatusCode().is4xxClientError());
        assertTrue(call(null, HttpMethod.POST, ROOT, null).getStatusCode().is4xxClientError());
        Account first = account();
        Account second = account();
        String symbol = quote();
        UUID id = UUID.randomUUID();
        assertEquals("PENDING", create(first, id, symbol, "LIMIT_BUY", 1, "90.00")
                .path("status").asString());
        assertEquals(0, list(second).size());
        assertEquals(HttpStatus.NOT_FOUND, call(second.token(), HttpMethod.POST,
                ROOT + "/" + id + "/cancel", null).getStatusCode());
        assertEquals("PENDING", list(first).get(0).path("status").asString());
    }

    @Test
    void immediateBuyIsIdempotentAndUpdatesExistingPortfolio() {
        Account account = account();
        String symbol = quote();
        UUID id = UUID.randomUUID();
        JsonNode result = create(account, id, symbol, "LIMIT_BUY", 2, "105.00");
        assertEquals("FILLED", result.path("status").asString());
        assertMoney("100.00", result.path("executionPrice"));
        assertEquals(result.path("tradeId"), create(account, id, symbol, "LIMIT_BUY", 2, "105.00")
                .path("tradeId"));
        assertEquals(HttpStatus.CONFLICT, call(account.token(), HttpMethod.POST, ROOT,
                body(id, symbol, "LIMIT_BUY", 3, "105.00")).getStatusCode());
        assertEquals(1, tradeCount(account));
        assertMoney("99800.00", portfolio(account).path("cashBalance"));
        assertEquals(2, portfolio(account).path("holdings").get(0).path("quantity").asInt());
    }

    @Test
    void pendingBuyFillsOnceAtCurrentPriceWhenProcessorRuns() {
        Account account = account();
        String symbol = quote();
        UUID id = UUID.randomUUID();
        assertEquals("PENDING", create(account, id, symbol, "LIMIT_BUY", 2, "90.00")
                .path("status").asString());
        assertEquals(0, tradeCount(account));
        change(symbol, "89.50");
        assertTrue(processor.processPending() >= 1);
        processor.processPending();
        assertEquals(1, tradeCount(account));
        JsonNode result = list(account).get(0);
        assertEquals("FILLED", result.path("status").asString());
        assertMoney("89.50", result.path("executionPrice"));
        assertMoney("99821.00", portfolio(account).path("cashBalance"));
    }

    @Test
    void limitSellAndStopLossReuseExistingTradeEngine() {
        Account account = account();
        String symbol = quote();
        create(account, UUID.randomUUID(), symbol, "LIMIT_BUY", 3, "100.00");
        UUID sell = UUID.randomUUID();
        assertEquals("PENDING", create(account, sell, symbol, "LIMIT_SELL", 1, "110.00")
                .path("status").asString());
        change(symbol, "112.00");
        assertTrue(orders.evaluate(account.id(), sell));
        UUID stop = UUID.randomUUID();
        assertEquals("PENDING", create(account, stop, symbol, "STOP_LOSS", 2, "95.00")
                .path("status").asString());
        change(symbol, "90.00");
        assertTrue(orders.evaluate(account.id(), stop));
        assertEquals(3, tradeCount(account));
        assertEquals(0, portfolio(account).path("holdings").size());
        assertMoney("99992.00", portfolio(account).path("cashBalance"));
    }

    @Test
    void insufficientFundsOrSharesRejectWithoutChangingAccount() {
        Account account = account();
        String symbol = quote();
        JsonNode cash = create(account, UUID.randomUUID(), symbol, "LIMIT_BUY", 1001, "100.00");
        assertEquals("REJECTED", cash.path("status").asString());
        assertTrue(cash.path("rejectionReason").asString().contains("cash"));
        // Shares are reserved when the order is placed, so an uncovered stop is refused at once.
        UUID stop = UUID.randomUUID();
        JsonNode shares = create(account, stop, symbol, "STOP_LOSS", 1, "90.00");
        assertEquals("REJECTED", shares.path("status").asString());
        assertEquals("Insufficient shares", shares.path("rejectionReason").asString());
        change(symbol, "89.00");
        assertFalse(orders.evaluate(account.id(), stop));
        assertEquals(0, tradeCount(account));
        assertMoney("100000.00", portfolio(account).path("cashBalance"));
        assertEquals(0, portfolio(account).path("holdings").size());
    }

    @Test
    void cancellationIsIdempotentAndPreventsLaterExecution() {
        Account account = account();
        String symbol = quote();
        UUID id = UUID.randomUUID();
        create(account, id, symbol, "LIMIT_BUY", 1, "90.00");
        for (int attempt = 0; attempt < 2; attempt++) {
            var result = call(account.token(), HttpMethod.POST, ROOT + "/" + id + "/cancel", null);
            assertEquals(HttpStatus.OK, result.getStatusCode());
            assertEquals("CANCELLED", result.getBody().path("status").asString());
        }
        change(symbol, "89.00");
        assertFalse(orders.evaluate(account.id(), id));
        assertEquals(0, tradeCount(account));
    }

    @Test
    void concurrentEvaluationCannotFillAnOrderTwice() throws Exception {
        Account account = account();
        String symbol = quote();
        UUID id = UUID.randomUUID();
        create(account, id, symbol, "LIMIT_BUY", 1, "90.00");
        change(symbol, "89.00");
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Callable<Boolean> action = () -> {
                start.await();
                return orders.evaluate(account.id(), id);
            };
            Future<Boolean> a = executor.submit(action);
            Future<Boolean> b = executor.submit(action);
            start.countDown();
            assertNotEquals(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS));
            assertEquals(1, tradeCount(account));
            assertMoney("99911.00", portfolio(account).path("cashBalance"));
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void rejectsInvalidQuantityAndTarget() {
        Account account = account();
        String symbol = quote();
        for (Object quantity : new Object[]{0, -1, 1.5, 1000001}) {
            assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), HttpMethod.POST, ROOT,
                    body(UUID.randomUUID(), symbol, "LIMIT_BUY", quantity, "100.00"))
                    .getStatusCode());
        }
        for (String price : new String[]{"0", "-1", "1.001", "100000000000000000"}) {
            assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), HttpMethod.POST, ROOT,
                    body(UUID.randomUUID(), symbol, "LIMIT_BUY", 1, price)).getStatusCode());
        }
        assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), HttpMethod.POST, ROOT,
                body(UUID.randomUUID(), symbol, "MARKET", 1, "100.00")).getStatusCode());
        assertEquals(0, list(account).size());
    }

    private Account account() {
        String email = UUID.randomUUID() + "@example.test";
        var registration = http.post().uri("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("displayName", "Order Tester", "email", email,
                        "password", "example-test-only-password"))
                .exchange()
                .returnResult(JsonNode.class);
        assertEquals(HttpStatus.ACCEPTED, registration.getStatus());
        UUID id = traders.findByEmail(email).orElseThrow().getId();
        return new Account(id, tokens.issue(id));
    }

    private String quote() {
        String symbol = "O" + UUID.randomUUID().toString().replace("-", "").substring(0, 12)
                .toUpperCase(java.util.Locale.ROOT);
        jdbc.update("""
                INSERT INTO stock_quotes(symbol, company_name, price, last_change_percent)
                VALUES (?, ?, ?, ?)
                """, symbol, "Order test quote", new BigDecimal("100.00"), BigDecimal.ZERO);
        return symbol;
    }

    private void change(String symbol, String price) {
        jdbc.update("UPDATE stock_quotes SET price = ? WHERE symbol = ?", new BigDecimal(price), symbol);
    }

    private JsonNode create(Account account, UUID id, String symbol, String type, int quantity, String price) {
        var result = call(account.token(), HttpMethod.POST, ROOT, body(id, symbol, type, quantity, price));
        assertEquals(HttpStatus.OK, result.getStatusCode(), String.valueOf(result.getBody()));
        return result.getBody();
    }

    private Map<String, Object> body(UUID id, String symbol, String type, Object quantity, String price) {
        return Map.of("id", id, "symbol", symbol, "type", type, "quantity", quantity, "targetPrice", price);
    }

    private JsonNode list(Account account) {
        var result = call(account.token(), HttpMethod.GET, ROOT, null);
        assertEquals(HttpStatus.OK, result.getStatusCode());
        return result.getBody();
    }

    private JsonNode portfolio(Account account) {
        var result = call(account.token(), HttpMethod.GET, "/portfolio", null);
        assertEquals(HttpStatus.OK, result.getStatusCode());
        return result.getBody();
    }

    private int tradeCount(Account account) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM paper_trades WHERE trader_id = ?",
                Integer.class, account.id());
    }

    private ResponseEntity<JsonNode> call(String token, HttpMethod method, String path, Object body) {
        var spec = http.method(method).uri("/api/v1" + path)
                .headers(h -> {
                    if (token != null) h.setBearerAuth(token);
                    h.setContentType(MediaType.APPLICATION_JSON);
                });
        var result = (body != null ? spec.body(body) : spec)
                .exchange()
                .returnResult(JsonNode.class);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    private static void assertMoney(String expected, JsonNode actual) {
        assertTrue(actual.isNumber());
        assertEquals(0, new BigDecimal(expected).compareTo(actual.decimalValue()));
    }

    private record Account(UUID id, String token) {
    }
}
