package com.tradeflow;

import tools.jackson.databind.JsonNode;
import com.tradeflow.analytics.PortfolioSnapshots;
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
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:tradeflow_analytics;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=false"
})
class PortfolioAnalyticsTest {
    private static final String ROOT = "/portfolio/analytics";
    @Autowired private RestTestClient http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TokenService tokens;
    @Autowired private TraderRepository traders;
    @Autowired private PortfolioSnapshots snapshots;

    @Test
    void rejectsUnauthenticatedRequestsAndInvalidRange() {
        assertTrue(call(null, ROOT, JsonNode.class).getStatusCode().is4xxClientError());
        assertTrue(call(null, ROOT + "/export?report=trades", String.class)
                .getStatusCode().is4xxClientError());
        Account account = account();
        assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), ROOT + "?range=99D",
                JsonNode.class).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), ROOT + "/export?report=invalid",
                JsonNode.class).getStatusCode());
    }

    @Test
    void emptyAccountHasNoInventedHistoryOrWinRate() {
        Account account = account();
        JsonNode result = analytics(account);
        assertMoney("100000.00", result.path("current").path("netWorth"));
        assertMoney("0.00", result.path("returnPercent"));
        assertMoney("100.00", result.path("cashPercent"));
        assertTrue(result.path("stats").path("winRate").isNull());
        assertTrue(result.path("bestRealizedSymbol").isNull());
        assertEquals(0, result.path("history").size());
    }

    @Test
    void calculatesRealizedUnrealizedReturnAllocationAndWinRate() {
        Account account = account();
        String symbol = quote();
        trade(account, symbol, "buy", 3);
        change(symbol, "120.00");
        trade(account, symbol, "sell", 1);
        change(symbol, "90.00");
        trade(account, symbol, "sell", 1);
        change(symbol, "100.00");
        trade(account, symbol, "sell", 1);
        trade(account, symbol, "buy", 2);
        change(symbol, "110.00");
        JsonNode result = analytics(account);
        JsonNode p = result.path("current");
        assertMoney("100030.00", p.path("netWorth"));
        assertMoney("10.00", p.path("realizedPnl"));
        assertMoney("20.00", p.path("unrealizedPnl"));
        assertMoney("0.03", result.path("returnPercent"));
        JsonNode stats = result.path("stats");
        assertEquals(5, stats.path("totalTrades").asInt());
        assertEquals(3, stats.path("sellTrades").asInt());
        assertEquals(1, stats.path("wins").asInt());
        assertEquals(1, stats.path("losses").asInt());
        assertEquals(1, stats.path("breakeven").asInt());
        assertMoney("33.33", stats.path("winRate"));
        assertEquals(symbol, result.path("bestRealizedSymbol").path("symbol").asString());
        assertMoney("220.00", result.path("allocation").get(0).path("marketValue"));
        assertMoney("0.22", result.path("allocation").get(0).path("percent"));
    }

    @Test
    void capturesActualValuationOncePerBucketAndIsolatesAccounts() {
        Account first = account();
        Account second = account();
        String symbol = quote();
        trade(first, symbol, "buy", 2);
        Instant sample = Instant.now().minus(20, ChronoUnit.MINUTES);
        snapshots.capture(sample);
        snapshots.capture(sample);
        change(symbol, "120.00");
        snapshots.capture(sample.plus(5, ChronoUnit.MINUTES));
        JsonNode history = analytics(first).path("history");
        assertEquals(2, history.size());
        assertMoney("100000.00", history.get(0).path("netWorth"));
        assertMoney("100040.00", history.get(1).path("netWorth"));
        JsonNode other = analytics(second).path("history");
        assertEquals(2, other.size());
        assertMoney("100000.00", other.get(1).path("netWorth"));
    }

    @Test
    void filtersHistoryByRangeAndRetainsOnlyThirtyDays() {
        Account account = account();
        Instant now = Instant.now();
        snapshots.capture(now.minus(31, ChronoUnit.DAYS));
        snapshots.capture(now.minus(3, ChronoUnit.DAYS));
        snapshots.capture(now.minus(10, ChronoUnit.MINUTES));
        assertEquals(1, call(account.token(), ROOT + "?range=1D", JsonNode.class)
                .getBody().path("history").size());
        assertEquals(2, call(account.token(), ROOT + "?range=30D", JsonNode.class)
                .getBody().path("history").size());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM portfolio_snapshots WHERE trader_id = ?",
                Integer.class, account.id()));
    }

    @Test
    void exportsOnlyOwnersTradesAndRecordedPortfolio() {
        Account first = account();
        Account second = account();
        String symbol = quote();
        trade(first, symbol, "buy", 2);
        snapshots.capture(Instant.now().minus(5, ChronoUnit.MINUTES));
        var csv = call(first.token(), ROOT + "/export?report=trades", String.class);
        assertEquals(HttpStatus.OK, csv.getStatusCode());
        assertEquals("text", csv.getHeaders().getContentType().getType());
        assertTrue(csv.getBody().contains(symbol));
        assertTrue(csv.getBody().contains("200.00"));
        assertFalse(call(second.token(), ROOT + "/export?report=trades", String.class)
                .getBody().contains(symbol));
        String performance = call(first.token(), ROOT + "/export?report=portfolio", String.class).getBody();
        assertTrue(performance.contains("RECORDED,"));
        assertTrue(performance.contains("CURRENT,"));
        assertTrue(performance.contains("100000.00"));
    }

    private Account account() {
        String email = UUID.randomUUID() + "@example.test";
        var registration = http.post().uri("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("displayName", "Analytics Tester", "email", email,
                        "password", "example-test-only-password"))
                .exchange()
                .returnResult(JsonNode.class);
        assertEquals(HttpStatus.ACCEPTED, registration.getStatus());
        UUID id = traders.findByEmail(email).orElseThrow().getId();
        return new Account(id, tokens.issue(id));
    }

    private String quote() {
        String symbol = "P" + UUID.randomUUID().toString().replace("-", "").substring(0, 12)
                .toUpperCase(java.util.Locale.ROOT);
        jdbc.update("INSERT INTO stock_quotes(symbol, company_name, price, last_change_percent) "
                + "VALUES (?, ?, ?, ?)", symbol, "Analytics test quote", new BigDecimal("100.00"),
                BigDecimal.ZERO);
        return symbol;
    }

    private void change(String symbol, String price) {
        jdbc.update("UPDATE stock_quotes SET price = ? WHERE symbol = ?", new BigDecimal(price), symbol);
    }

    private void trade(Account account, String symbol, String side, int quantity) {
        var result = http.post().uri("/api/v1/trades/" + side)
                .headers(h -> h.setBearerAuth(account.token()))
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("symbol", symbol, "quantity", quantity))
                .exchange()
                .returnResult(JsonNode.class);
        assertEquals(HttpStatus.CREATED, result.getStatus(), String.valueOf(result.getResponseBody()));
    }

    private JsonNode analytics(Account account) {
        var result = call(account.token(), ROOT, JsonNode.class);
        assertEquals(HttpStatus.OK, result.getStatusCode(), String.valueOf(result.getBody()));
        return result.getBody();
    }

    private <T> ResponseEntity<T> call(String token, String path, Class<T> type) {
        var spec = http.get().uri("/api/v1" + path);
        if (token != null) {
            spec.headers(h -> h.setBearerAuth(token));
        }
        var result = spec.exchange().returnResult(type);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    private void assertMoney(String expected, JsonNode actual) {
        assertTrue(actual.isNumber());
        assertEquals(0, new BigDecimal(expected).compareTo(actual.decimalValue()));
    }

    private record Account(UUID id, String token) {
    }
}
