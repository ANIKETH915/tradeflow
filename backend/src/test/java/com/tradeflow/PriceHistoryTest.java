package com.tradeflow;

import tools.jackson.databind.JsonNode;
import com.tradeflow.service.MarketSimulationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:tradeflow_history;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "tradeflow.simulation.enabled=false"
})
class PriceHistoryTest {

    @Autowired
    private RestTestClient http;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private MarketSimulationService simulation;

    private JsonNode getJson(String uri) {
        return http.get().uri(uri).exchange().returnResult(JsonNode.class).getResponseBody();
    }

    private HttpStatusCode getStatus(String uri) {
        return http.get().uri(uri).exchange().returnResult(String.class).getStatus();
    }

    @Test
    void returnsOnlyRecordedSimulatedPrices() {
        JsonNode body = getJson("/api/v1/market/stocks/aapl/history");
        assertNotNull(body);
        assertEquals("AAPL", body.path("symbol").asString());
        assertEquals("SIMULATED", body.path("marketDataMode").asString());
        assertEquals(1, body.path("points").size());
        assertEquals(17850.00, body.path("points").get(0).path("price").asDouble());
    }

    @Test
    void rejectsUnknownSymbolAndInvalidRange() {
        assertEquals(HttpStatus.NOT_FOUND, getStatus("/api/v1/market/stocks/UNKNOWN/history"));
        assertEquals(HttpStatus.BAD_REQUEST, getStatus("/api/v1/market/stocks/AAPL/history?range=INVALID"));
    }

    @Test
    @Transactional
    void advancesQuotesAndHistoryTogetherWithoutDuplicateUpdates() {
        Instant latest = jdbc.queryForObject("SELECT MAX(updated_at) FROM stock_quotes",
                OffsetDateTime.class).toInstant();
        Instant next = latest.plusSeconds(301);
        assertEquals(5, simulation.advance(next));
        assertEquals(0, simulation.advance(next.plusSeconds(60)));
        assertEquals(2, jdbc.queryForObject(
                "SELECT COUNT(*) FROM market_price_history WHERE symbol = 'AAPL'", Integer.class));
        BigDecimal current = jdbc.queryForObject(
                "SELECT price FROM stock_quotes WHERE symbol = 'AAPL'", BigDecimal.class);
        BigDecimal recorded = jdbc.queryForObject("""
                SELECT price FROM market_price_history WHERE symbol = 'AAPL'
                ORDER BY recorded_at DESC LIMIT 1
                """, BigDecimal.class);
        assertNotNull(current);
        assertEquals(0, current.compareTo(recorded));
        assertTrue(current.signum() > 0);
    }

    @Test
    void returnsCandlesAndNullIndicatorsFromTheExistingHistoryRoute() {
        JsonNode body = getJson("/api/v1/market/stocks/AAPL/history?range=7D&interval=15M");
        assertNotNull(body);
        assertEquals("SIMULATED", body.path("marketDataMode").asString());
        assertEquals(900, body.path("intervalSeconds").asInt());
        assertEquals(1, body.path("bars").size());
        JsonNode bar = body.path("bars").get(0);
        assertEquals(17850.00, bar.path("close").asDouble());
        assertEquals(bar.path("open"), bar.path("high"));
        assertEquals(bar.path("low"), bar.path("close"));
        assertEquals(1, bar.path("sampleCount").asInt());
        assertTrue(bar.path("sma20").isNull() || bar.path("sma20").isMissingNode());
        assertTrue(bar.path("rsi14").isNull() || bar.path("rsi14").isMissingNode());
    }

    @Test
    void rejectsInvalidChartParameters() {
        assertEquals(HttpStatus.BAD_REQUEST, getStatus("/api/v1/market/stocks/AAPL/history?interval=2M"));
        assertEquals(HttpStatus.BAD_REQUEST, getStatus("/api/v1/market/stocks/AAPL/history?range=INVALID&interval=15M"));
    }
}
