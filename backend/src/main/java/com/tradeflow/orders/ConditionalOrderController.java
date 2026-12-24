package com.tradeflow.orders;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** The original order API, kept unchanged for existing clients. New features live in OrderController. */
@RestController
@RequestMapping("/api/v1/conditional-orders")
public class ConditionalOrderController {

    private final ConditionalOrderService orders;

    public ConditionalOrderController(ConditionalOrderService orders) {
        this.orders = orders;
    }

    @GetMapping
    public ResponseEntity<List<Order>> list(@AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(orders.list(owner(jwt)));
    }

    @PostMapping
    public ResponseEntity<Order> create(@AuthenticationPrincipal Jwt jwt,
            @RequestBody ConditionalOrderService.Request request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(orders.create(owner(jwt), request));
    }

    @PostMapping("/{id}/cancel")
    public ResponseEntity<Order> cancel(@AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(orders.cancel(owner(jwt), id));
    }

    private static UUID owner(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
