package com.tradeflow.analytics;

import com.tradeflow.service.TradingService;
import com.tradeflow.service.PriceHistoryService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/research")
public class ResearchController {
    /**
     * Every price that seven days can hold at the shortest simulation interval, one minute, with a
     * little room for timer drift. A test always uses all of them: leaving some out would move the signals.
     */
    static final int MAX_SAMPLES = 7 * 24 * 60 + 60;

    private final TradingService trading;
    private final PortfolioSnapshots snapshots;
    private final PriceHistoryService prices;

    public ResearchController(TradingService trading, PortfolioSnapshots snapshots,
                              PriceHistoryService prices) {
        this.trading = trading;
        this.snapshots = snapshots;
        this.prices = prices;
    }

    @GetMapping("/risk")
    public ResponseEntity<RiskReport> risk(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "7D") String range) {
        int days = switch (range) {
            case "1D" -> 1;
            case "7D" -> 7;
            case "30D" -> 30;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid range");
        };
        UUID id = UUID.fromString(jwt.getSubject());
        var portfolio = trading.portfolio(id);
        Instant now = Instant.now();
        var points = snapshots.history(id, now.minus(days, ChronoUnit.DAYS), now).stream()
                .map(sample -> new RiskMetrics.Point(sample.capturedAt(), sample.netWorth()))
                .toList();
        var metrics = RiskMetrics.calculate(points);
        double largest = portfolio.holdings().stream()
                .mapToDouble(h -> h.marketValue().doubleValue()).max().orElse(0);
        double netWorth = portfolio.netWorth().doubleValue();
        double concentration = netWorth > 0 ? 100 * largest / netWorth : 0;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new RiskReport(range, concentration, metrics,
                        RiskMetrics.score(concentration, metrics)));
    }

    @GetMapping("/backtest")
    public ResponseEntity<BacktestEngine.Result> backtest(@RequestParam String symbol,
            @RequestParam(defaultValue = "7D") String range,
            @RequestParam(defaultValue = "SMA_CROSSOVER") String strategy,
            @RequestParam(defaultValue = "100000") String capital) {
        if (!"1D".equals(range) && !"7D".equals(range)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid backtest range");
        }
        BigDecimal amount;
        BacktestEngine.Strategy selected;
        try {
            if (!capital.matches("[0-9]{1,8}(\\.[0-9]{1,2})?")) {
                throw new IllegalArgumentException();
            }
            amount = new BigDecimal(capital);
            if (amount.compareTo(BigDecimal.valueOf(1000)) < 0
                    || amount.compareTo(BigDecimal.valueOf(10000000)) > 0) {
                throw new IllegalArgumentException();
            }
            selected = BacktestEngine.Strategy.valueOf(strategy);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid strategy or capital");
        }
        var history = prices.getHistory(symbol, range);
        var points = history.points().stream()
                .map(p -> new TechnicalIndicators.PricePoint(p.recordedAt(), p.price())).toList();
        if (points.size() > MAX_SAMPLES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Too many samples; choose 1D");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(BacktestEngine.run(points, selected, amount));
    }

    public record RiskReport(String range, double largestStockPercent,
                             RiskMetrics.Metrics metrics, Double score) {
    }
}
