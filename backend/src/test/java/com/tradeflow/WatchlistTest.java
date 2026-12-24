package com.tradeflow;

import tools.jackson.databind.JsonNode;
import com.tradeflow.service.MarketSimulationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:tradeflow_watchlist;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=false"
})
class WatchlistTest {

    private static final String ROOT = "/api/v1/watchlist";

    @Autowired
    private RestTestClient http;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private MarketSimulationService simulation;

    @Autowired
    private PlatformTransactionManager transactions;

    @Test
    void rejectsUnauthenticatedAccess() {
        assertTrue(http.get().uri(ROOT).exchange().returnResult(JsonNode.class).getStatus().is4xxClientError());
        assertTrue(http.post().uri(ROOT + "/items/AAPL").exchange().returnResult(JsonNode.class)
                .getStatus().is4xxClientError());
    }

    @Test
    void persistsWatchlistAndIsolatesOwners() {
        String first = registerAndLogin();
        String second = registerAndLogin();
        assertEquals(200, call(first, HttpMethod.POST, "/items/aapl", null).getStatusCode().value());
        assertEquals(200, call(first, HttpMethod.POST, "/items/AAPL", null).getStatusCode().value());
        assertEquals(1, snapshot(first).path("items").size());
        assertEquals("AAPL", snapshot(first).path("items").get(0).path("symbol").asString());
        assertEquals(0, snapshot(second).path("items").size());
        call(second, HttpMethod.DELETE, "/items/AAPL", null);
        assertEquals(1, snapshot(first).path("items").size());
        assertEquals(HttpStatus.NOT_FOUND,
                call(first, HttpMethod.POST, "/items/UNKNOWN", null).getStatusCode());
        assertEquals(200, call(first, HttpMethod.DELETE, "/items/AAPL", null).getStatusCode().value());
        assertEquals(0, snapshot(first).path("items").size());
    }

    @Test
    void createsImmediateAlertsAndSupportsAcknowledgementWithoutCrossAccountAccess() {
        String first = registerAndLogin();
        String second = registerAndLogin();
        Map<String, String> body = Map.of("symbol", "AAPL", "direction", "ABOVE", "targetPrice", "1.00");
        ResponseEntity<JsonNode> created = call(first, HttpMethod.POST, "/alerts", body);
        assertEquals(200, created.getStatusCode().value());
        String id = created.getBody().path("id").asString();
        assertEquals(id, call(first, HttpMethod.POST, "/alerts", body).getBody().path("id").asString());
        JsonNode alert = snapshot(first).path("alerts").get(0);
        assertFalse(alert.path("triggeredAt").isNull());
        assertTrue(alert.path("triggeredPrice").asDouble() >= 1.00);
        assertEquals(0, snapshot(second).path("alerts").size());
        assertEquals(HttpStatus.NOT_FOUND,
                call(second, HttpMethod.POST, "/alerts/" + id + "/acknowledge", null).getStatusCode());
        call(second, HttpMethod.DELETE, "/alerts/" + id, null);
        assertEquals(1, snapshot(first).path("alerts").size());
        assertEquals(200, call(first, HttpMethod.POST, "/alerts/" + id + "/acknowledge", null)
                .getStatusCode().value());
        assertFalse(snapshot(first).path("alerts").get(0).path("acknowledgedAt").isNull());
        assertEquals(200, call(first, HttpMethod.DELETE, "/alerts/" + id, null).getStatusCode().value());
        assertEquals(0, snapshot(first).path("alerts").size());
    }

    @Test
    void rejectsInvalidTargetsAndDirections() {
        String token = registerAndLogin();
        for (String price : new String[]{"0", "-1", "1.001", "100000000000000000"}) {
            assertEquals(HttpStatus.BAD_REQUEST, call(token, HttpMethod.POST, "/alerts",
                    Map.of("symbol", "AAPL", "direction", "ABOVE", "targetPrice", price)).getStatusCode());
        }
        assertEquals(HttpStatus.BAD_REQUEST, call(token, HttpMethod.POST, "/alerts",
                Map.of("symbol", "AAPL", "direction", "INVALID", "targetPrice", "100")).getStatusCode());
        assertEquals(0, snapshot(token).path("alerts").size());
    }

    @Test
    void marketUpdateTriggersAnActiveAlertOnceInTheSameTransaction() {
        String token = registerAndLogin();
        BigDecimal before = jdbc.queryForObject(
                "SELECT price FROM stock_quotes WHERE symbol = 'AAPL'", BigDecimal.class);
        assertNotNull(before);
        BigDecimal target = before.multiply(BigDecimal.valueOf(2)).setScale(2);
        ResponseEntity<JsonNode> created = call(token, HttpMethod.POST, "/alerts", Map.of(
                "symbol", "AAPL", "direction", "ABOVE", "targetPrice", target.toPlainString()));
        assertEquals(200, created.getStatusCode().value());
        UUID id = UUID.fromString(created.getBody().path("id").asString());
        assertTrue(snapshot(token).path("alerts").get(0).path("triggeredAt").isNull()
                || snapshot(token).path("alerts").get(0).path("triggeredAt").isMissingNode());
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            // A controlled quote fixture makes the random +/-0.5% simulation deterministic
            // with respect to the threshold, without altering production simulation behavior.
            jdbc.update("UPDATE stock_quotes SET price = ? WHERE symbol = 'AAPL'",
                    target.multiply(BigDecimal.valueOf(2)));
            Instant latest = jdbc.queryForObject("SELECT MAX(updated_at) FROM stock_quotes",
                    OffsetDateTime.class).toInstant();
            assertTrue(simulation.advance(latest.plusSeconds(301)) > 0);
            OffsetDateTime triggered = jdbc.queryForObject(
                    "SELECT triggered_at FROM price_alerts WHERE id = ?", OffsetDateTime.class, id);
            assertNotNull(triggered);
            BigDecimal price = jdbc.queryForObject(
                    "SELECT triggered_price FROM price_alerts WHERE id = ?", BigDecimal.class, id);
            assertTrue(price.compareTo(target) >= 0);
            assertTrue(simulation.advance(latest.plusSeconds(602)) > 0);
            assertEquals(triggered, jdbc.queryForObject(
                    "SELECT triggered_at FROM price_alerts WHERE id = ?", OffsetDateTime.class, id));
            assertEquals(0, price.compareTo(jdbc.queryForObject(
                    "SELECT triggered_price FROM price_alerts WHERE id = ?", BigDecimal.class, id)));
            status.setRollbackOnly();
        });
        JsonNode alert = snapshot(token).path("alerts").get(0);
        assertTrue(alert.path("triggeredAt").isNull() || alert.path("triggeredAt").isMissingNode());
    }

    private String registerAndLogin() {
        String email = "watch-" + UUID.randomUUID() + "@example.test";
        String password = "WatchlistTest!123456";
        var registration = http.post().uri("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("displayName", "Watchlist Tester", "email", email, "password", password))
                .exchange()
                .returnResult(JsonNode.class);
        assertEquals(HttpStatus.ACCEPTED, registration.getStatus());
        var login = http.post().uri("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("email", email, "password", password))
                .exchange()
                .returnResult(JsonNode.class);
        assertEquals(HttpStatus.OK, login.getStatus());
        String token = login.getResponseBody().path("accessToken").asString();
        assertFalse(token.isBlank());
        return token;
    }

    private JsonNode snapshot(String token) {
        ResponseEntity<JsonNode> result = call(token, HttpMethod.GET, "", null);
        assertEquals(HttpStatus.OK, result.getStatusCode());
        assertNotNull(result.getBody());
        return result.getBody();
    }

    private ResponseEntity<JsonNode> call(String token, HttpMethod method, String path, Object body) {
        var spec = http.method(method).uri(ROOT + path)
                .headers(h -> h.setBearerAuth(token));
        var result = (body != null ? spec.contentType(MediaType.APPLICATION_JSON).body(body) : spec)
                .exchange()
                .returnResult(JsonNode.class);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }
}
