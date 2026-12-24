package com.tradeflow;

import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.test.context.ContextConfigurationAttributes;
import org.springframework.test.context.ContextCustomizer;
import org.springframework.test.context.ContextCustomizerFactory;
import org.springframework.test.context.MergedContextConfiguration;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Runs every "test" profile suite on a disposable local PostgreSQL instead of H2 when
 * TRADEFLOW_LOCAL_PG_URL is set. Each Spring context gets its own schema.
 * Only a loopback database named tradeflow_test* is accepted.
 */
public class LocalPostgresCustomizer implements ContextCustomizerFactory {

    static final String URL = System.getenv("TRADEFLOW_LOCAL_PG_URL");

    @Override
    public ContextCustomizer createContextCustomizer(Class<?> test, List<ContextConfigurationAttributes> config) {
        return URL == null || PostgreSQLTradingIT.class.isAssignableFrom(test) ? null : new Customizer();
    }

    private record Customizer() implements ContextCustomizer {
        @Override
        public void customizeContext(ConfigurableApplicationContext context, MergedContextConfiguration config) {
            if (!URL.matches("jdbc:postgresql://(127\\.0\\.0\\.1|localhost):\\d+/tradeflow_test[a-z0-9_]*")) {
                throw new IllegalStateException("TRADEFLOW_LOCAL_PG_URL must be a loopback tradeflow_test database");
            }
            String schema = "t_" + UUID.randomUUID().toString().replace("-", "");
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("local-postgres", Map.of(
                    "spring.datasource.url", URL + "?currentSchema=" + schema,
                    "spring.datasource.username", System.getenv("TRADEFLOW_LOCAL_PG_USER"),
                    "spring.datasource.password", System.getenv("TRADEFLOW_LOCAL_PG_PASSWORD"),
                    "spring.datasource.driver-class-name", "org.postgresql.Driver",
                    "spring.flyway.default-schema", schema,
                    "spring.flyway.create-schemas", "true")));
        }
    }
}
