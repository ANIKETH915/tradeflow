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
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:tradeflow_research;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=false"
})
class ResearchApiTest {
    private static final String ROOT = "/research";
    @Autowired private RestTestClient http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TokenService tokens;
    @Autowired private TraderRepository traders;

    @Test
    void endpointsRequireAuthenticationAndValidateInputs() {
        assertTrue(call(null, ROOT + "/risk", JsonNode.class).getStatusCode().is4xxClientError());
        assertTrue(call(null, ROOT + "/backtest?symbol=AAPL", JsonNode.class)
                .getStatusCode().is4xxClientError());
        Account account = account();
        assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), ROOT + "/risk?range=99D",
                JsonNode.class).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), ROOT
                + "/backtest?symbol=AAPL&capital=10", JsonNode.class).getStatusCode());
    }

    @Test
    void riskHistoryIsAccountScoped() {
        Account first = account();
        Account second = account();
        Instant now = Instant.now().minusSeconds(900);
        jdbc.update("""
                INSERT INTO portfolio_snapshots
                    (trader_id, sample_bucket, captured_at, cash_balance, holdings_value, cost_basis)
                VALUES (?, ?, ?, ?, ?, ?)
                """, first.id(), Math.floorDiv(now.getEpochSecond(), 300),
                java.sql.Timestamp.from(now), new BigDecimal("100000"), BigDecimal.ZERO,
                BigDecimal.ZERO);
        var a = call(first.token(), ROOT + "/risk", JsonNode.class);
        var b = call(second.token(), ROOT + "/risk", JsonNode.class);
        assertEquals(HttpStatus.OK, a.getStatusCode());
        assertEquals(HttpStatus.OK, b.getStatusCode());
        assertEquals(1, a.getBody().path("metrics").path("samples").asInt());
        assertEquals(0, b.getBody().path("metrics").path("samples").asInt());
        assertTrue(a.getBody().path("score").isNull());
    }

    @Test
    void backtestUsesRecordedPricesAndNeverChangesAccount() {
        Account account = account();
        String symbol = quote();
        Instant start = Instant.now().minusSeconds(1200);
        int[] prices = {100, 120, 90};
        for (int i = 0; i < prices.length; i++) {
            jdbc.update("INSERT INTO market_price_history(symbol, recorded_at, price) VALUES (?, ?, ?)",
                    symbol, java.sql.Timestamp.from(start.plusSeconds(i * 300L)),
                    BigDecimal.valueOf(prices[i]));
        }
        var response = call(account.token(), ROOT + "/backtest?symbol=" + symbol
                + "&strategy=BUY_HOLD&capital=1000", JsonNode.class);
        assertEquals(HttpStatus.OK, response.getStatusCode(), String.valueOf(response.getBody()));
        assertMoney("760", response.getBody().path("finalEquity"));
        assertEquals(3, response.getBody().path("samples").asInt());
        assertMoney("100000", call(account.token(), "/portfolio", JsonNode.class)
                .getBody().path("cashBalance"));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM paper_trades WHERE trader_id = ?",
                Integer.class, account.id()));
    }

    @Test
    void sevenDaysOfOneMinutePricesAreAllUsed() {
        Account account = account();
        String symbol = quote();
        Instant start = Instant.now().minusSeconds(7 * 86_400L - 60);
        java.util.List<Object[]> rows = new java.util.ArrayList<>();
        for (int i = 0; i < 10_078; i++) {
            rows.add(new Object[]{symbol, java.sql.Timestamp.from(start.plusSeconds(i * 60L)),
                    BigDecimal.valueOf(10_000 + Math.round(300 * Math.sin(i / 90.0)), 2)});
        }
        jdbc.batchUpdate("INSERT INTO market_price_history(symbol, recorded_at, price) VALUES (?, ?, ?)", rows);
        for (String strategy : new String[]{"BUY_HOLD", "SMA_CROSSOVER", "RSI"}) {
            var response = call(account.token(), ROOT + "/backtest?symbol=" + symbol
                    + "&range=7D&strategy=" + strategy, JsonNode.class);
            assertEquals(HttpStatus.OK, response.getStatusCode(), String.valueOf(response.getBody()));
            assertEquals(10_078, response.getBody().path("samples").asInt());
            assertEquals(10_078, response.getBody().path("equity").size());
        }
        // Far more prices than the simulator can record are still refused.
        jdbc.update("INSERT INTO market_price_history(symbol, recorded_at, price) "
                + "SELECT symbol, recorded_at + INTERVAL '1' SECOND, price FROM market_price_history WHERE symbol = ?",
                symbol);
        assertEquals(HttpStatus.BAD_REQUEST, call(account.token(), ROOT + "/backtest?symbol=" + symbol
                + "&range=7D", JsonNode.class).getStatusCode());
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
