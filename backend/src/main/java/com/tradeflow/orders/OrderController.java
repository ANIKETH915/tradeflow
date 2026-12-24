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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Full order API: every order type, expiry, editing, exit plans and side-effect-free estimates. */
@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {

    private final ConditionalOrderService orders;
    private final OrderEstimateService estimates;

    public OrderController(ConditionalOrderService orders, OrderEstimateService estimates) {
        this.orders = orders;
        this.estimates = estimates;
    }

    @GetMapping
    public ResponseEntity<ConditionalOrderService.OrderPage> list(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String status, @RequestParam(required = false) String symbol,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ok(orders.page(owner(jwt), status, symbol, page, size));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Order> get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return ok(orders.get(owner(jwt), id));
    }

    @PostMapping
    public ResponseEntity<Order> place(@AuthenticationPrincipal Jwt jwt,
            @RequestBody ConditionalOrderService.PlaceRequest request) {
        return ok(orders.create(owner(jwt), request));
    }

    @PostMapping("/exit-plans")
    public ResponseEntity<ConditionalOrderService.ExitPlan> exitPlan(@AuthenticationPrincipal Jwt jwt,
            @RequestBody ConditionalOrderService.ExitPlanRequest request) {
        return ok(orders.createExitPlan(owner(jwt), request));
    }

    @PostMapping("/{id}/modify")
    public ResponseEntity<Order> modify(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @RequestBody ConditionalOrderService.ModifyRequest request) {
        return ok(orders.modify(owner(jwt), id, request));
    }

    @PostMapping("/{id}/cancel")
    public ResponseEntity<Order> cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return ok(orders.cancel(owner(jwt), id));
    }

    @PostMapping("/estimate/preview")
    public ResponseEntity<OrderEstimateService.Preview> preview(@AuthenticationPrincipal Jwt jwt,
            @RequestBody OrderEstimateService.PreviewRequest request) {
        return ok(estimates.preview(owner(jwt), request));
    }

    @PostMapping("/estimate/risk-reward")
    public ResponseEntity<OrderEstimateService.RiskReward> riskReward(@AuthenticationPrincipal Jwt jwt,
            @RequestBody OrderEstimateService.RiskRewardRequest request) {
        return ok(estimates.riskReward(owner(jwt), request));
    }

    private static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static UUID owner(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
