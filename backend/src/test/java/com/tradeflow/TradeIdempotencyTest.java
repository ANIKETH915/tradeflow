package com.tradeflow;

import tools.jackson.databind.JsonNode;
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
        "spring.datasource.url=jdbc:h2:mem:tradeflow_idempotency;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=false"
})
class TradeIdempotencyTest {
    @Autowired private RestTestClient http;
    @Autowired private TokenService tokens;
    @Autowired private TraderRepository traders;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void replayReturnsOriginalReceiptAfterOtherTrade() {
        Account account = account();
        UUID key = UUID.randomUUID();
        var first = trade(account, "buy", "aapl", 1, key);
        assertEquals(HttpStatus.CREATED, first.getStatusCode());
        assertEquals(HttpStatus.CREATED, trade(account, "buy", "AAPL", 1,
                UUID.randomUUID()).getStatusCode());
        var replay = trade(account, "buy", "AAPL", 1, key);
        assertEquals(HttpStatus.CREATED, replay.getStatusCode());
        assertEquals(first.getBody(), replay.getBody());
        assertEquals(2, count(account));
        assertMoney("64300", account);
    }

    @Test
    void changingPayloadForAnExistingKeyIsRejected() {
        Account account = account();
        UUID key = UUID.randomUUID();
        assertEquals(HttpStatus.CREATED, trade(account, "buy", "AAPL", 1, key).getStatusCode());
        assertEquals(HttpStatus.CONFLICT, trade(account, "buy", "AAPL", 2, key).getStatusCode());
        assertEquals(HttpStatus.CONFLICT, trade(account, "sell", "AAPL", 1, key).getStatusCode());
        assertEquals(1, count(account));
        assertMoney("82150", account);
    }

    @Test
    void keyIsScopedToAccount() {
        Account a = account();
        Account b = account();
        UUID key = UUID.randomUUID();
        var first = trade(a, "buy", "AAPL", 1, key);
        var second = trade(b, "buy", "AAPL", 1, key);
        assertEquals(HttpStatus.CREATED, first.getStatusCode());
        assertEquals(HttpStatus.CREATED, second.getStatusCode());
        assertNotEquals(first.getBody().path("trade").path("id"),
                second.getBody().path("trade").path("id"));
        assertEquals(1, count(a));
        assertEquals(1, count(b));
    }

    @Test
    void concurrentReplayProducesOneTrade() throws Exception {
        Account account = account();
        UUID key = UUID.randomUUID();
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        Callable<ResponseEntity<JsonNode>> task = () -> {
            start.await();
            return trade(account, "buy", "AAPL", 1, key);
        };
        try {
            var a = executor.submit(task);
            var b = executor.submit(task);
            start.countDown();
            var first = a.get(15, TimeUnit.SECONDS);
            var second = b.get(15, TimeUnit.SECONDS);
            assertEquals(HttpStatus.CREATED, first.getStatusCode());
            assertEquals(HttpStatus.CREATED, second.getStatusCode());
            assertEquals(first.getBody(), second.getBody());
            assertEquals(1, count(account));
            assertMoney("82150", account);
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void failedTradeDoesNotCreateReceiptOrChangeBalance() {
        Account account = account();
        UUID key = UUID.randomUUID();
        assertEquals(HttpStatus.CONFLICT, trade(account, "buy", "AAPL", 10, key).getStatusCode());
        assertEquals(0, count(account));
        assertMoney("100000", account);
    }

    @Test
    void corsPreflightAllowsOnlyConfiguredBrowserOrigin() {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("http://localhost:5173");
        headers.setAccessControlRequestMethod(HttpMethod.POST);
        headers.setAccessControlRequestHeaders(java.util.List.of("Authorization", "Idempotency-Key"));
        var accepted = exchange("/api/v1/trades/buy", HttpMethod.OPTIONS, headers, null, String.class);
        assertTrue(accepted.getStatusCode().is2xxSuccessful());
        assertEquals("http://localhost:5173", accepted.getHeaders().getAccessControlAllowOrigin());
        headers.setOrigin("https://unapproved.example");
        var denied = exchange("/api/v1/trades/buy", HttpMethod.OPTIONS, headers, null, String.class);
        assertEquals(HttpStatus.FORBIDDEN, denied.getStatusCode());
    }

    @Test
    void apiSecurityHeadersArePresent() {
        var response = exchange("/api/v1/status", HttpMethod.GET, null, null, String.class);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
        assertEquals("no-referrer", response.getHeaders().getFirst("Referrer-Policy"));
        assertTrue(response.getHeaders().getFirst("Content-Security-Policy")
                .contains("frame-ancestors 'none'"));
    }

    @Test
    void receiptLookupReturnsOnlyTheOwnersOriginalExecution() {
        Account owner = account();
        Account other = account();
        UUID key = UUID.randomUUID();
        String path = "/api/v1/trades/receipts/" + key;
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(owner.token());
        assertEquals(HttpStatus.NOT_FOUND, exchange(path, HttpMethod.GET, headers, null, JsonNode.class).getStatusCode());
        var execution = trade(owner, "buy", "AAPL", 1, key);
        assertEquals(HttpStatus.CREATED, execution.getStatusCode());
        var lookup = exchange(path, HttpMethod.GET, headers, null, JsonNode.class);
        assertEquals(execution.getBody(), lookup.getBody());
        headers.setBearerAuth(other.token());
        assertEquals(HttpStatus.NOT_FOUND, exchange(path, HttpMethod.GET, headers, null, JsonNode.class).getStatusCode());
        assertEquals(1, count(owner));
    }

    private Account account() {
        String email = UUID.randomUUID() + "@example.test";
        var result = exchange("/api/v1/auth/register", HttpMethod.POST, null,
                Map.of("displayName", "Security Test", "email", email,
                        "password", "example-test-only-password"), JsonNode.class);
        assertEquals(HttpStatus.ACCEPTED, result.getStatusCode());
        UUID id = traders.findByEmail(email).orElseThrow().getId();
        return new Account(id, tokens.issue(id));
    }

    private ResponseEntity<JsonNode> trade(Account account, String side, String symbol,
                                           int quantity, UUID key) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(account.token());
        headers.set("Idempotency-Key", key.toString());
        return exchange("/api/v1/trades/" + side, HttpMethod.POST, headers,
                Map.of("symbol", symbol, "quantity", quantity), JsonNode.class);
    }

    private <T> ResponseEntity<T> exchange(String uri, HttpMethod method, HttpHeaders headers,
                                           Object body, Class<T> type) {
        var spec = http.method(method).uri(uri);
        if (headers != null && !headers.isEmpty()) {
            spec.headers(h -> h.addAll(headers));
        }
        var result = (body != null ? spec.body(body) : spec)
                .exchange()
                .returnResult(type);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    private int count(Account account) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM paper_trades WHERE trader_id = ?",
                Integer.class, account.id());
    }

    private void assertMoney(String expected, Account account) {
        BigDecimal actual = jdbc.queryForObject("SELECT cash_balance FROM paper_accounts WHERE trader_id = ?",
                BigDecimal.class, account.id());
        assertEquals(0, new BigDecimal(expected).compareTo(actual));
    }

    private record Account(UUID id, String token) {}
}
