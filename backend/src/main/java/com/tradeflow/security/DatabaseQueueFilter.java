package com.tradeflow.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.function.IntSupplier;

/**
 * Answers at once when too many requests already wait for a database connection.
 * While the database is frozen those requests would otherwise take every server thread, and the
 * host would restart a healthy process because its liveness check could not be answered.
 */
final class DatabaseQueueFilter extends OncePerRequestFilter {
    /** Half of Tomcat's default 200 threads; ordinary use never comes near it. */
    static final int MAX_WAITING = 100;
    private final IntSupplier waiting;

    DatabaseQueueFilter(IntSupplier waiting) {
        this.waiting = waiting;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        // The status check has its own bound and must keep telling clients what is wrong.
        return !path.startsWith("/api/v1/") || path.equals("/api/v1/status")
                || path.equals("/api/v1/market/stream");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        if (waiting.getAsInt() < MAX_WAITING) {
            chain.doFilter(request, response);
            return;
        }
        // Nothing was started, so the client may safely send the same request again.
        response.setStatus(503);
        response.setHeader("Retry-After", "5");
        response.setHeader("Cache-Control", "no-store");
        response.setContentType("application/json");
        response.getWriter().write("{\"message\":\"Service temporarily unavailable\"}");
    }
}
