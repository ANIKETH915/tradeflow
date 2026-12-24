package com.tradeflow.config;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

/**
 * Takes the place of Spring Boot's own "db" indicator, which this bean name switches off. That one
 * waits on the pool in the request thread, so checks would queue up while the database is frozen.
 */
@Component("dbHealthIndicator")
class DatabaseHealth implements HealthIndicator {
    private final DatabaseProbe probe;

    DatabaseHealth(DatabaseProbe probe) {
        this.probe = probe;
    }

    @Override
    public Health health() {
        return (probe.isReady() ? Health.up() : Health.down()).build();
    }
}
