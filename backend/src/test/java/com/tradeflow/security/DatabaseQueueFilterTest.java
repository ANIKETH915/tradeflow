package com.tradeflow.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class DatabaseQueueFilterTest {

    @Test
    void refusesOnlyWhenTheQueueIsLongAndNeverTheStatusCheck() throws Exception {
        assertTrue(passes("/api/v1/portfolio", DatabaseQueueFilter.MAX_WAITING - 1));
        assertFalse(passes("/api/v1/portfolio", DatabaseQueueFilter.MAX_WAITING));
        assertTrue(passes("/api/v1/status", 1_000));
        assertTrue(passes("/actuator/health/liveness", 1_000));
    }

    private static boolean passes(String path, int waiting) throws Exception {
        var request = new MockHttpServletRequest("GET", path);
        request.setServletPath(path);
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();
        new DatabaseQueueFilter(() -> waiting).doFilter(request, response, chain);
        boolean passed = chain.getRequest() != null;
        assertEquals(passed ? 200 : 503, response.getStatus());
        assertEquals(passed ? null : "5", response.getHeader("Retry-After"));
        return passed;
    }
}
