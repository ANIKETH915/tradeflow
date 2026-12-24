package com.tradeflow.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import static org.junit.jupiter.api.Assertions.*;

class ApiBudgetFilterTest {
    @Test
    void loginAttemptsAreLimitedAndForwardingHeadersCannotBypassBudget() throws Exception {
        ApiBudgetFilter filter = new ApiBudgetFilter();
        for (int i = 0; i < 31; i++) {
            MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/login");
            request.setServletPath("/api/v1/auth/login");
            request.setRemoteAddr("192.0.2.1");
            request.addHeader("X-Forwarded-For", "198.51.100." + i);
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            assertEquals(i < 30 ? 200 : 429, response.getStatus());
            if (i == 30) {
                assertEquals("60", response.getHeader("Retry-After"));
                assertTrue(response.getContentAsString().contains("Too many requests"));
            }
        }
    }

    @Test
    void conditionalOrdersShareTradeBudgetAndRegisterMatchesAuthBudget() throws Exception {
        ApiBudgetFilter filter = new ApiBudgetFilter();
        for (int i = 0; i < 31; i++) {
            MockHttpServletRequest reg = new MockHttpServletRequest("POST", "/api/v1/auth/register");
            reg.setServletPath("/api/v1/auth/register");
            reg.setRemoteAddr("192.0.2.2");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(reg, response, new MockFilterChain());
            assertEquals(i < 30 ? 200 : 429, response.getStatus());
        }
        for (int i = 0; i < 61; i++) {
            MockHttpServletRequest order = new MockHttpServletRequest("POST", "/api/v1/conditional-orders");
            order.setServletPath("/api/v1/conditional-orders");
            order.setRemoteAddr("192.0.2.3");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(order, response, new MockFilterChain());
            assertEquals(i < 60 ? 200 : 429, response.getStatus());
        }
    }
}
