package com.tradeflow.controller;

import com.tradeflow.analytics.PerformanceService;
import com.tradeflow.dto.PortfolioResponse;
import com.tradeflow.dto.TradeExecutionResponse;
import com.tradeflow.dto.TradeHistoryResponse;
import com.tradeflow.dto.TradeRequest;
import com.tradeflow.entity.PaperTrade;
import com.tradeflow.service.TradingService;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class TradingController {
    private final TradingService trading;
    private final PerformanceService performance;

    public TradingController(TradingService trading, PerformanceService performance) {
        this.trading = trading;
        this.performance = performance;
    }

    @PostMapping("/trades/buy")
    public ResponseEntity<TradeExecutionResponse> buy(@AuthenticationPrincipal Jwt jwt,
                                                       @Valid @RequestBody TradeRequest request,
            @RequestHeader(value = "Idempotency-Key", required = false) UUID requestKey) {
        return execute(jwt, request, PaperTrade.Side.BUY, requestKey);
    }

    @PostMapping("/trades/sell")
    public ResponseEntity<TradeExecutionResponse> sell(@AuthenticationPrincipal Jwt jwt,
                                                        @Valid @RequestBody TradeRequest request,
            @RequestHeader(value = "Idempotency-Key", required = false) UUID requestKey) {
        return execute(jwt, request, PaperTrade.Side.SELL, requestKey);
    }

    @GetMapping("/trades/receipts/{key}")
    public ResponseEntity<TradeExecutionResponse> receipt(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID key) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(trading.receipt(UUID.fromString(jwt.getSubject()), key));
    }

    @GetMapping("/portfolio")
    public ResponseEntity<PortfolioResponse> portfolio(@AuthenticationPrincipal Jwt jwt) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(trading.portfolio(UUID.fromString(jwt.getSubject())));
    }

    @GetMapping("/portfolio/performance")
    public ResponseEntity<PerformanceService.Performance> performance(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "30D") String range) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(performance.performance(UUID.fromString(jwt.getSubject()), range));
    }

    @GetMapping("/trades")
    public ResponseEntity<TradeHistoryResponse> history(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String symbol,
            @RequestParam(required = false) PaperTrade.Side side) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(trading.history(UUID.fromString(jwt.getSubject()), page, size, symbol, side));
    }

    private ResponseEntity<TradeExecutionResponse> execute(Jwt jwt, TradeRequest request,
            PaperTrade.Side side, UUID requestKey) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(trading.execute(UUID.fromString(jwt.getSubject()), request, side, requestKey));
    }
}
