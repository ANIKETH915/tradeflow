package com.tradeflow;

import tools.jackson.databind.JsonNode;
import com.tradeflow.repository.TraderRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.client.RestTestClient;

import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("test")
@AutoConfigureRestTestClient
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AuthControllerTest {
    private static final String PATH = "/api/v1/auth";
    private static final String PASSWORD = "example-test-only-password";
    @Autowired private RestTestClient http;
    @Autowired private TraderRepository traders;
    @Autowired private PasswordEncoder passwords;
    @Autowired private JwtEncoder encoder;

    private String email() { return UUID.randomUUID() + "@example.test"; }

    private ResponseEntity<JsonNode> register(String email, String password) {
        var result = http.post().uri(PATH + "/register")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("displayName", "Test Trader", "email", email, "password", password))
                .exchange()
                .returnResult(JsonNode.class);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    private ResponseEntity<JsonNode> login(String email, String password) {
        var result = http.post().uri(PATH + "/login")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("email", email, "password", password))
                .exchange()
                .returnResult(JsonNode.class);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    private ResponseEntity<JsonNode> me(String token) {
        var spec = http.get().uri(PATH + "/me");
        if (token != null) {
            spec.headers(h -> h.setBearerAuth(token));
        }
        var result = spec.exchange().returnResult(JsonNode.class);
        return ResponseEntity.status(result.getStatus())
                .headers(result.getResponseHeaders())
                .body(result.getResponseBody());
    }

    @Test void createsAccountAndHashesPassword() {
        String email = email();
        var result = register(email, PASSWORD);
        assertEquals(HttpStatus.ACCEPTED, result.getStatusCode());
        JsonNode body = result.getBody();
        assertNotNull(body);
        assertTrue(body.path("accepted").asBoolean());
        assertFalse(body.has("id"));
        body = login(email, PASSWORD).getBody().path("trader");
        assertEquals(100000.0, body.path("cashBalance").asDouble());
        assertEquals("INR", body.path("currency").asString());
        assertFalse(body.has("passwordHash"));
        String hash = traders.findByEmail(email).orElseThrow().getPasswordHash();
        assertNotEquals(PASSWORD, hash);
        assertTrue(passwords.matches(PASSWORD, hash));
    }

    @Test
    void duplicateEmailPreservesCredentialsWithoutDisclosingExistence() {
        String email = email();
        var first = register(email, PASSWORD);
        var duplicate = register(email.toUpperCase(java.util.Locale.ROOT), PASSWORD + "x");
        assertEquals(HttpStatus.ACCEPTED, first.getStatusCode());
        assertEquals(first.getStatusCode(), duplicate.getStatusCode());
        assertEquals(first.getBody(), duplicate.getBody());
        assertEquals(HttpStatus.UNAUTHORIZED, login(email, PASSWORD + "x").getStatusCode());
        assertEquals(HttpStatus.OK, login(email, PASSWORD).getStatusCode());
    }

    @Test void invalidRegistrationIsRejected() {
        assertEquals(HttpStatus.BAD_REQUEST, register("not-an-email", "short").getStatusCode());
    }

    @Test void rejectsPasswordOverBcryptByteLimit() {
        assertEquals(HttpStatus.BAD_REQUEST, register(email(), "é".repeat(37)).getStatusCode());
    }

    @Test void loginAndProfileUseAuthenticatedIdentity() {
        String email = email();
        var registered = register(email, PASSWORD);
        assertEquals(HttpStatus.ACCEPTED, registered.getStatusCode());
        var login = login(email, PASSWORD);
        assertEquals(HttpStatus.OK, login.getStatusCode());
        JsonNode token = login.getBody();
        assertNotNull(token);
        assertEquals("Bearer", token.path("tokenType").asString());
        assertEquals(900, token.path("expiresIn").asInt());
        var profile = me(token.path("accessToken").asString());
        assertEquals(HttpStatus.OK, profile.getStatusCode());
        assertEquals(email, profile.getBody().path("email").asString());
        assertEquals(traders.findByEmail(email).orElseThrow().getId().toString(),
                profile.getBody().path("id").asString());
    }

    @Test void wrongPasswordAndUnknownUserAreRejected() {
        String email = email();
        assertEquals(HttpStatus.ACCEPTED, register(email, PASSWORD).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, login(email, "wrong-password").getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, login(email(), PASSWORD).getStatusCode());
    }

    @Test void profileRequiresValidBearerToken() {
        assertEquals(HttpStatus.UNAUTHORIZED,
                http.get().uri(PATH + "/me").exchange().returnResult(String.class).getStatus());
        assertEquals(HttpStatus.UNAUTHORIZED, me("invalid.token.value").getStatusCode());
    }

    @Test
    void rejectsOversizedJsonBeforeValidation() {
        var response = register(email(), "x".repeat(17_000));
        assertEquals(413, response.getStatusCode().value());
    }

    @Test
    void rejectsExpiredAndModifiedTokens() {
        String email = email();
        register(email, PASSWORD);
        String token = login(email, PASSWORD).getBody().path("accessToken").asString();
        int signature = token.lastIndexOf('.') + 1;
        String changed = token.substring(0, signature)
                + (token.charAt(signature) == 'A' ? 'B' : 'A') + token.substring(signature + 1);
        assertEquals(HttpStatus.UNAUTHORIZED, me(changed).getStatusCode());

        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder()
                .issuer("tradeflow")
                .audience(List.of("tradeflow-api"))
                .subject(traders.findByEmail(email).orElseThrow().getId().toString())
                .issuedAt(now.minusSeconds(1200))
                .expiresAt(now.minusSeconds(300))
                .build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        String expired = encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        assertEquals(HttpStatus.UNAUTHORIZED, me(expired).getStatusCode());
    }
}
