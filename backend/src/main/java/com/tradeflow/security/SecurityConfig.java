package com.tradeflow.security;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import jakarta.servlet.DispatcherType;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import java.net.URI;
import java.util.Arrays;
import java.util.List;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import java.util.Base64;
import java.util.UUID;

@Configuration
public class SecurityConfig {
    static final String ISSUER = "tradeflow";
    static final String AUDIENCE = "tradeflow-api";

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http,
            @Value("${tradeflow.api.max-json-bytes:16384}") int maxJsonBytes,
            DataSource dataSource) throws Exception {
        return http
                // Only Authorization-header bearer tokens; no cookie-based authentication.
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .headers(headers -> headers
                        .addHeaderWriter(new StaticHeadersWriter("Referrer-Policy", "no-referrer"))
                        .addHeaderWriter(new StaticHeadersWriter("Content-Security-Policy",
                                "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")))
                .addFilterAfter(new ApiBudgetFilter(), BearerTokenAuthenticationFilter.class)
                .addFilterAfter(new DatabaseQueueFilter(() -> waitingForConnection(dataSource)), ApiBudgetFilter.class)
                .addFilterAfter(new JsonBodyLimitFilter(maxJsonBytes), DatabaseQueueFilter.class)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/status", "/actuator/health",
                                "/actuator/health/liveness", "/actuator/health/readiness",
                                "/api/v1/market/stocks", "/api/v1/market/stocks/*",
                                "/api/v1/market/stocks/*/history").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/register", "/api/v1/auth/login").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/me", "/api/v1/portfolio",
                                "/api/v1/trades", "/api/v1/trades/receipts/*").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/trades/buy", "/api/v1/trades/sell").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/market/stream").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/watchlist").authenticated()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/watchlist/items/*", "/api/v1/watchlist/alerts",
                                "/api/v1/watchlist/alerts/*/acknowledge").authenticated()
                        .requestMatchers(HttpMethod.DELETE,
                                "/api/v1/watchlist/items/*", "/api/v1/watchlist/alerts/*").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/conditional-orders").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/research/risk",
                                "/api/v1/research/backtest").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/portfolio/analytics",
                                "/api/v1/portfolio/analytics/export").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/conditional-orders",
                                "/api/v1/conditional-orders/*/cancel").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/orders", "/api/v1/orders/*",
                                "/api/v1/portfolio/performance").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/orders", "/api/v1/orders/exit-plans",
                                "/api/v1/orders/estimate/preview", "/api/v1/orders/estimate/risk-reward",
                                "/api/v1/orders/*/modify", "/api/v1/orders/*/cancel").authenticated()
                        .anyRequest().denyAll())
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(unauthorizedHandler())
                        .accessDeniedHandler(accessDeniedHandler()))
                .oauth2ResourceServer(oauth -> oauth
                        .authenticationEntryPoint(unauthorizedHandler())
                        .accessDeniedHandler(accessDeniedHandler())
                        .jwt(Customizer.withDefaults()))
                .build();
    }

    private static int waitingForConnection(DataSource dataSource) {
        // The pool starts with its first connection; until then nothing can wait for it.
        return dataSource instanceof HikariDataSource pool && pool.getHikariPoolMXBean() != null
                ? pool.getHikariPoolMXBean().getThreadsAwaitingConnection() : 0;
    }

    private static org.springframework.security.web.AuthenticationEntryPoint unauthorizedHandler() {
        return (request, response, authException) -> {
            response.setStatus(401);
            response.setHeader("WWW-Authenticate", "Bearer");
            response.setHeader("Cache-Control", "no-store");
            response.setContentType("application/json");
            response.getWriter().write("{\"message\":\"Authentication required\"}");
        };
    }

    private static org.springframework.security.web.access.AccessDeniedHandler accessDeniedHandler() {
        return (request, response, deniedException) -> {
            response.setStatus(403);
            response.setHeader("Cache-Control", "no-store");
            response.setContentType("application/json");
            response.getWriter().write("{\"message\":\"Access denied\"}");
        };
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(
            @Value("${tradeflow.api.allowed-origins:http://localhost:5173,http://127.0.0.1:5173}")
            String origins) {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(Arrays.stream(origins.split(","))
                .map(String::strip).filter(origin -> !origin.isEmpty())
                .map(SecurityConfig::validateOrigin).distinct().toList());
        cors.setAllowedMethods(List.of("GET", "POST", "DELETE", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type", "Idempotency-Key"));
        cors.setExposedHeaders(List.of("Retry-After", "Content-Disposition", "X-TradeFlow-Truncated"));
        cors.setAllowCredentials(false);
        cors.setMaxAge(600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/v1/**", cors);
        return source;
    }

    private static String validateOrigin(String value) {
        URI uri = URI.create(value);
        if (!("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))
                || uri.getHost() == null || uri.getUserInfo() != null
                || uri.getQuery() != null || uri.getFragment() != null
                || !uri.getPath().isEmpty()) {
            throw new IllegalArgumentException("Invalid API origin");
        }
        return value;
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    SecretKey jwtSecretKey(@Value("${tradeflow.jwt.secret}") String encoded) {
        byte[] key = Base64.getDecoder().decode(encoded);
        if (key.length < 32) {
            throw new IllegalArgumentException("TRADEFLOW_JWT_SECRET must encode at least 32 random bytes");
        }
        return new SecretKeySpec(key, "HmacSHA256");
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey key) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey key) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(key)
                .macAlgorithm(MacAlgorithm.HS256).build();
        OAuth2TokenValidator<Jwt> claims = jwt -> {
            boolean valid = jwt.getExpiresAt() != null && jwt.getIssuedAt() != null
                    && jwt.getAudience() != null && jwt.getAudience().contains(AUDIENCE);
            try { UUID.fromString(jwt.getSubject()); }
            catch (RuntimeException ex) { valid = false; }
            return valid ? OAuth2TokenValidatorResult.success()
                    : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Invalid token claims", null));
        };
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(ISSUER), claims));
        return decoder;
    }
}
