package com.tradeflow.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

/**
 * Uses the peer address resolved by Tomcat/Spring (only honoring forwarding headers when
 * configured via server.forward-headers-strategy on trusted proxies).
 * Separates unauthenticated peer budgets from authenticated account budgets so peer-IP
 * bursts cannot exhaust capacity for signed-in traders.
 */
public final class ApiBudgetFilter extends OncePerRequestFilter {
    private final RequestBudget peerBudget = new RequestBudget(
            10_000, TimeUnit.MINUTES.toNanos(1), System::nanoTime);
    private final RequestBudget accountBudget = new RequestBudget(
            20_000, TimeUnit.MINUTES.toNanos(1), System::nanoTime);

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String path = request.getServletPath();
        if (!path.startsWith("/api/v1/") || "OPTIONS".equals(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }
        String peer = request.getRemoteAddr();
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        boolean authenticated = authentication instanceof JwtAuthenticationToken;
        RequestBudget primaryBudget = authenticated ? accountBudget : peerBudget;
        String identity = authenticated
                ? "account:" + ((JwtAuthenticationToken) authentication).getToken().getSubject()
                : "peer:" + peer;
        boolean allowed = primaryBudget.allow("api:" + identity, 300);
        if (allowed && "POST".equals(request.getMethod())) {
            if (path.equals("/api/v1/auth/login")) {
                allowed = peerBudget.allow("login:" + peer, 30);
            } else if (path.equals("/api/v1/auth/register")) {
                allowed = peerBudget.allow("register:" + peer, 30);
            } else if (path.startsWith("/api/v1/trades/")
                    || path.equals("/api/v1/conditional-orders")
                    || (path.startsWith("/api/v1/orders") && !path.startsWith("/api/v1/orders/estimate/"))) {
                allowed = primaryBudget.allow("trade:" + identity, 60);
            }
        }
        if (allowed && path.equals("/api/v1/research/backtest")) {
            allowed = primaryBudget.allow("research:" + identity, 12);
        }
        if (!allowed) {
            response.setStatus(429);
            response.setHeader("Retry-After", "60");
            response.setHeader("Cache-Control", "no-store");
            response.setContentType("application/json");
            response.getWriter().write("{\"message\":\"Too many requests. Try again in a minute.\"}");
            return;
        }
        chain.doFilter(request, response);
    }
}
