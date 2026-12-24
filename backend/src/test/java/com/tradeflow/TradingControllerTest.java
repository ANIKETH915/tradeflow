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
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class TradingControllerTest {
    private static final String API = "/api/v1";
    @Autowired private RestTestClient http;
    @Autowired private TokenService tokens;
    @Autowired private TraderRepository traders;
    @Autowired private JdbcTemplate jdbc;

    private String account() {
        String email = UUID.randomUUID() + "@example.test";
        var result = http.post().uri(API + "/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("displayName", "Trading Test", "email", email,
                        "password", "example-test-only-password"))
                .exchange()
                .returnResult(JsonNode.class);
        assertEquals(HttpStatus.ACCEPTED, result.getStatus());
        return tokens.issue(traders.findByEmail(email).orElseThrow().getId());
    }

    private ResponseEntity<JsonNode> request(String token, HttpMethod method, String path, Object body) {
        var spec = http.method(method).uri(API + path)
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

    private ResponseEntity<JsonNode> trade(String token, String side, String symbol, Object qty) {
        return request(token, HttpMethod.POST, "/trades/" + side, Map.of("symbol", symbol, "quantity", qty));
    }

    private JsonNode portfolio(String token) {
        var result = request(token, HttpMethod.GET, "/portfolio", null);
        assertEquals(HttpStatus.OK, result.getStatusCode());
        return result.getBody();
    }

    private JsonNode history(String token, String query) {
        var result = request(token, HttpMethod.GET, "/trades" + query, null);
        assertEquals(HttpStatus.OK, result.getStatusCode());
        return result.getBody();
    }

    private void money(String expected, JsonNode actual) {
        assertTrue(actual.isNumber(), "Expected numeric monetary field: " + actual);
        assertEquals(0, new BigDecimal(expected).compareTo(actual.decimalValue()));
    }

    @Test void buyUpdatesCashHoldingsAndHistory() {
        String token = account();
        var result = trade(token, "buy", "aapl", 2);
        assertEquals(HttpStatus.CREATED, result.getStatusCode());
        money("64300", result.getBody().path("cashBalance"));
        money("35700", result.getBody().path("trade").path("totalAmount"));
        JsonNode p = portfolio(token);
        money("100000", p.path("netWorth"));
        money("35700", p.path("investedAmount"));
        assertEquals(2, p.path("holdings").get(0).path("quantity").asInt());
        assertEquals(1, history(token, "").path("totalElements").asInt());
    }

    @Test void partialSellTracksRealizedAndUnrealizedProfit() {
        String token = account();
        String symbol = "T" + UUID.randomUUID().toString().replace("-", "").substring(0, 10).toUpperCase(java.util.Locale.ROOT);
        jdbc.update("insert into stock_quotes(symbol,company_name,price,last_change_percent) values (?,?,?,?)",
                symbol, "Test Quote", new BigDecimal("100.00"), BigDecimal.ZERO);
        try {
            assertEquals(HttpStatus.CREATED, trade(token, "buy", symbol, 3).getStatusCode());
            jdbc.update("update stock_quotes set price=? where symbol=?", new BigDecimal("130.00"), symbol);
            assertEquals(HttpStatus.CREATED, trade(token, "buy", symbol, 1).getStatusCode());
            jdbc.update("update stock_quotes set price=? where symbol=?", new BigDecimal("150.00"), symbol);
            var sale = trade(token, "sell", symbol, 1);
            assertEquals(HttpStatus.CREATED, sale.getStatusCode());
            money("42.50", sale.getBody().path("trade").path("realizedPnl"));
            JsonNode p = portfolio(token);
            money("322.50", p.path("investedAmount"));
            money("127.50", p.path("unrealizedPnl"));
            money("170.00", p.path("totalPnl"));
            money("100170.00", p.path("netWorth"));
            assertEquals(3, p.path("holdings").get(0).path("quantity").asInt());
            assertEquals(HttpStatus.CREATED, trade(token, "sell", symbol, 3).getStatusCode());
            p = portfolio(token);
            assertEquals(0, p.path("holdings").size());
            money("170.00", p.path("realizedPnl"));
            money("0", p.path("unrealizedPnl"));
        } finally {
            // This quote is unique to the test; remove its dependent records in the test DB.
            jdbc.update("delete from paper_trades where symbol=?", symbol);
            jdbc.update("delete from holdings where symbol=?", symbol);
            jdbc.update("delete from stock_quotes where symbol=?", symbol);
        }
    }

    @Test void insufficientCashLeavesAccountUnchanged() {
        String token = account();
        assertEquals(HttpStatus.CONFLICT, trade(token, "buy", "AAPL", 6).getStatusCode());
        JsonNode p = portfolio(token);
        money("100000", p.path("cashBalance"));
        assertEquals(0, p.path("holdings").size());
        assertEquals(0, history(token, "").path("totalElements").asInt());
    }

    @Test void oversellingDoesNotChangeExistingHolding() {
        String token = account();
        assertEquals(HttpStatus.CREATED, trade(token, "buy", "AAPL", 1).getStatusCode());
        assertEquals(HttpStatus.CONFLICT, trade(token, "sell", "AAPL", 2).getStatusCode());
        JsonNode p = portfolio(token);
        money("82150", p.path("cashBalance"));
        assertEquals(1, p.path("holdings").get(0).path("quantity").asInt());
        assertEquals(1, history(token, "").path("totalElements").asInt());
    }

    @Test void invalidRequestsAndUnknownStocksAreRejected() {
        String token = account();
        assertEquals(HttpStatus.BAD_REQUEST, trade(token, "buy", "AAPL", 0).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, trade(token, "buy", "AAPL", 1.5).getStatusCode());
        assertEquals(HttpStatus.NOT_FOUND, trade(token, "buy", "UNKNOWN", 1).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, request(token, HttpMethod.GET, "/trades?size=101", null).getStatusCode());
        assertEquals(0, history(token, "").path("totalElements").asInt());
    }

    @Test void unauthenticatedAccessIsRejected() {
        assertEquals(HttpStatus.UNAUTHORIZED, request(null, HttpMethod.GET, "/portfolio", null).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, trade(null, "buy", "AAPL", 1).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, request("invalid.token.value", HttpMethod.GET, "/trades", null).getStatusCode());
    }

    @Test void usersCannotAccessEachOthersHoldingsOrHistory() {
        String first = account();
        String second = account();
        assertEquals(HttpStatus.CREATED, trade(first, "buy", "AAPL", 1).getStatusCode());
        assertEquals(HttpStatus.CONFLICT, trade(second, "sell", "AAPL", 1).getStatusCode());
        assertEquals(0, portfolio(second).path("holdings").size());
        assertEquals(0, history(second, "").path("totalElements").asInt());
        assertEquals(1, history(first, "").path("totalElements").asInt());
    }

    @Test void concurrentBuysCannotOverspend() throws Exception {
        String token = account();
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        Callable<HttpStatusCode> buy = () -> {
            start.await();
            return trade(token, "buy", "AAPL", 4).getStatusCode();
        };
        try {
            Future<HttpStatusCode> a = pool.submit(buy);
            Future<HttpStatusCode> b = pool.submit(buy);
            start.countDown();
            var one = a.get(20, TimeUnit.SECONDS);
            var two = b.get(20, TimeUnit.SECONDS);
            assertTrue((one.equals(HttpStatus.CREATED) && two.equals(HttpStatus.CONFLICT))
                    || (two.equals(HttpStatus.CREATED) && one.equals(HttpStatus.CONFLICT)), one + " / " + two);
            money("28600", portfolio(token).path("cashBalance"));
            assertEquals(4, portfolio(token).path("holdings").get(0).path("quantity").asInt());
            assertEquals(1, history(token, "").path("totalElements").asInt());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test void historyIsPaginated() {
        String token = account();
        assertEquals(HttpStatus.CREATED, trade(token, "buy", "AAPL", 1).getStatusCode());
        assertEquals(HttpStatus.CREATED, trade(token, "sell", "AAPL", 1).getStatusCode());
        JsonNode firstPage = history(token, "?page=0&size=1");
        assertEquals(2, firstPage.path("totalElements").asInt());
        assertEquals(2, firstPage.path("totalPages").asInt());
        assertEquals(1, firstPage.path("items").size());
        assertEquals("SELL", firstPage.path("items").get(0).path("side").asString());
    }
}
