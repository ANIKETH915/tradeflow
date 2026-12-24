package com.tradeflow.controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.sql.SQLException;
import java.sql.SQLTransientConnectionException;

import static org.junit.jupiter.api.Assertions.assertEquals;

class DatabaseOutageTest {

    @Test
    void lostConnectionsAreRetryableAndOtherFailuresAreNot() {
        assertStatus(HttpStatus.SERVICE_UNAVAILABLE, new SQLException("terminated", "57P01"));
        assertStatus(HttpStatus.SERVICE_UNAVAILABLE, new SQLException("closed", "08003"));
        assertStatus(HttpStatus.SERVICE_UNAVAILABLE, new SQLException("Connection is closed"));
        assertStatus(HttpStatus.SERVICE_UNAVAILABLE, new SQLTransientConnectionException("request timed out"));
        assertStatus(HttpStatus.INTERNAL_SERVER_ERROR, new SQLException("syntax", "42601"));
        assertStatus(HttpStatus.INTERNAL_SERVER_ERROR, new IllegalStateException("bug"));
    }

    private static void assertStatus(HttpStatus expected, Exception cause) {
        RuntimeException wrapped = new RuntimeException("wrapper", cause);
        assertEquals(expected, new TradingErrorHandler().unexpected(wrapped).getStatusCode());
        assertEquals(expected, new AuthErrorHandler().unexpected(wrapped).getStatusCode());
    }

    @Test
    void aBrowserThatLeftIsNotAServerError() {
        var gone = new org.springframework.http.converter.HttpMessageNotWritableException(
                "Could not write JSON", new java.io.IOException("Broken pipe"));
        org.junit.jupiter.api.Assertions.assertNull(new TradingErrorHandler().unexpected(gone));
    }
}
