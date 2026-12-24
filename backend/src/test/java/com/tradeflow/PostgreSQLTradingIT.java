package com.tradeflow;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;
import javax.sql.DataSource;

import static org.junit.jupiter.api.Assertions.*;

/** Explicitly selected PostgreSQL integration suite; never part of routine H2 tests. */
@ActiveProfiles(profiles = "postgres-test", inheritProfiles = false)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@EnabledIfEnvironmentVariable(named = "TRADEFLOW_PG_TEST_ENABLED", matches = "true")
class PostgreSQLTradingIT extends TradingControllerTest {

    private static final String SCHEMA = "tf_it_" + UUID.randomUUID().toString().replace("-", "");

    @Autowired private DataSource dataSource;
    @Autowired private JdbcTemplate postgresJdbc;

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        String host = required("TRADEFLOW_PG_TEST_HOST");
        if (!host.matches("[A-Za-z0-9.-]+\\.neon\\.tech") || host.contains("-pooler")) {
            throw new IllegalArgumentException("Use a direct Neon hostname, not a connection string or pooler.");
        }
        String username = required("TRADEFLOW_PG_TEST_USER");
        String password = required("TRADEFLOW_PG_TEST_PASSWORD");
        String url = "jdbc:postgresql://" + host + ":5432/tradeflow_test"
                + "?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory"
                + "&currentSchema=" + SCHEMA;

        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        String signingKey = Base64.getEncoder().encodeToString(key);

        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> username);
        registry.add("spring.datasource.password", () -> password);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> 4);
        registry.add("spring.datasource.hikari.minimum-idle", () -> 0);
        registry.add("spring.flyway.default-schema", () -> SCHEMA);
        registry.add("spring.flyway.schemas", () -> SCHEMA);
        registry.add("spring.flyway.create-schemas", () -> true);
        registry.add("spring.flyway.clean-disabled", () -> true);
        registry.add("spring.jpa.properties.hibernate.default_schema", () -> SCHEMA);
        registry.add("tradeflow.jwt.secret", () -> signingKey);
    }

    private static String required(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("Missing test environment variable: " + key);
        }
        return value;
    }

    @Test
    void verifiesRealPostgreSqlAndIsolatedFlywaySchema() throws Exception {
        try (var connection = dataSource.getConnection()) {
            assertEquals("PostgreSQL", connection.getMetaData().getDatabaseProductName());
        }
        assertEquals("tradeflow_test", postgresJdbc.queryForObject("select current_database()", String.class));
        assertEquals(SCHEMA, postgresJdbc.queryForObject("select current_schema()", String.class));
        for (String version : new String[]{"1", "2", "3", "4"}) {
            Integer count = postgresJdbc.queryForObject(
                    "select count(*) from flyway_schema_history where version = ? and success = true",
                    Integer.class, version);
            assertEquals(1, count);
        }
        assertTrue(postgresJdbc.queryForObject("select count(*) from stock_quotes", Integer.class) >= 5);
    }
}
