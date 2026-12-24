package com.tradeflow;

import tools.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.client.RestTestClient;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MarketControllerTest {
    @Autowired
    private RestTestClient restClient;

    private static final String PATH = "/api/v1/market/stocks";

    private ResponseEntity<JsonNode> getJson(String uri) {
        var result = restClient.get().uri(uri).exchange().returnResult(JsonNode.class);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    @Test
    void shouldListSeededStocksInSymbolOrder() {
        ResponseEntity<JsonNode> response = getJson(PATH);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        JsonNode body = response.getBody();
        assertNotNull(body);
        assertTrue(body.isArray());
        assertEquals(5, body.size());
        assertEquals("AAPL", body.get(0).path("symbol").asString());
        assertEquals("TSLA", body.get(4).path("symbol").asString());
    }

    @Test
    void shouldFindStockIgnoringCase() {
        ResponseEntity<JsonNode> response = getJson(PATH + "/aapl");
        assertEquals(HttpStatus.OK, response.getStatusCode());
        JsonNode body = response.getBody();
        assertNotNull(body);
        assertEquals("AAPL", body.path("symbol").asString());
        assertEquals("Apple", body.path("companyName").asString());
    }

    @Test
    void shouldClearlyIdentifySimulatedPrices() {
        JsonNode body = getJson(PATH + "/AAPL").getBody();
        assertNotNull(body);
        assertEquals(17850.00, body.path("price").asDouble(), 0.00001);
        assertEquals("INR", body.path("currency").asString());
        assertEquals("SIMULATED", body.path("marketDataMode").asString());
        assertTrue(body.path("updatedAt").isString());
    }

    @Test
    void shouldReturnNotFoundForUnknownSymbol() {
        assertEquals(HttpStatus.NOT_FOUND, getJson(PATH + "/UNKNOWN").getStatusCode());
    }
}
