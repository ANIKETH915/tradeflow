package com.tradeflow.config;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * Stops a silently dropped database connection from blocking a request thread for ever.
 * Options in the JDBC URL win over these, and TLS settings are left entirely to the URL.
 */
@Component
class PostgresTimeouts implements BeanPostProcessor {

    private static final Map<String, String> DEFAULTS = Map.of(
            "tcpKeepAlive", "true",
            "connectTimeout", "10",
            // Must stay above the transaction timeout, which ends an ordinary slow statement first.
            "socketTimeout", "30"
    );

    @Override
    public Object postProcessBeforeInitialization(Object bean, String name) {
        if (bean instanceof HikariDataSource pool && pool.getJdbcUrl() != null
                && pool.getJdbcUrl().startsWith("jdbc:postgresql:")) {
            DEFAULTS.forEach(pool.getDataSourceProperties()::putIfAbsent);
        }
        return bean;
    }
}
