package com.tradeflow.controller;

import java.sql.SQLException;
import java.sql.SQLTransientConnectionException;

/**
 * Recognizes a lost database connection behind a generic persistence exception, such as a
 * hosted database restarting between two requests, so clients see a retryable 503.
 */
final class DatabaseOutage {

    private DatabaseOutage() {
    }

    static boolean causedBy(Throwable error) {
        int depth = 0;
        for (Throwable cause = error; cause != null && depth < 20; cause = cause.getCause(), depth++) {
            if (cause instanceof SQLException sql && lostConnection(sql)) {
                return true;
            }
        }
        return false;
    }

    private static boolean lostConnection(SQLException ex) {
        // The pool had no connection to give in time.
        if (ex instanceof SQLTransientConnectionException) {
            return true;
        }
        String state = ex.getSQLState();
        // 08: connection exception. 57P01-57P03: server shutting down, crashed or starting.
        // The pool reports use of a connection it already discarded without any SQLState.
        return state == null ? "Connection is closed".equals(ex.getMessage())
                : state.startsWith("08") || state.startsWith("57P0");
    }
}
