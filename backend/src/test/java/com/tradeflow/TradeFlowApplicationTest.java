package com.tradeflow;

import java.util.List;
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
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT
)
class TradeFlowApplicationTest {

    @Autowired
    private RestTestClient restClient;

    private ResponseEntity<JsonNode> getJson(String uri) {
        var result = restClient.get().uri(uri).exchange().returnResult(JsonNode.class);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    @Test
    void shouldReturnApplicationStatus() {

        ResponseEntity<JsonNode> response = getJson("/api/v1/status");

        assertEquals(HttpStatus.OK, response.getStatusCode());

        JsonNode body = response.getBody();

        assertNotNull(body);
        assertEquals("TradeFlow", body.path("application").asString());
        assertEquals("UP", body.path("status").asString());
        assertEquals("PAPER_TRADING", body.path("mode").asString());
        assertEquals("v1", body.path("apiVersion").asString());
    }

    @Test
    void probesArePublicAndShowNoDetails() {
        for (String probe : List.of("liveness", "readiness")) {
            ResponseEntity<JsonNode> response = getJson("/actuator/health/" + probe);
            assertEquals(HttpStatus.OK, response.getStatusCode());
            assertEquals("{\"status\":\"UP\"}", response.getBody().toString());
        }
    }

    @Test
    void shouldReturnHealthyApplication() {

        ResponseEntity<JsonNode> response = getJson("/actuator/health");

        assertEquals(HttpStatus.OK, response.getStatusCode());

        JsonNode body = response.getBody();

        assertNotNull(body);
        assertEquals("UP", body.path("status").asString());
    }
}