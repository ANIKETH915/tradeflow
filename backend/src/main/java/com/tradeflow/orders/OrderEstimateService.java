package com.tradeflow.orders;

import com.tradeflow.analytics.PortfolioMetrics;
import com.tradeflow.dto.HoldingResponse;
import com.tradeflow.dto.PortfolioResponse;
import com.tradeflow.entity.Holding;
import com.tradeflow.entity.StockQuote;
import com.tradeflow.repository.StockQuoteRepository;
import com.tradeflow.service.QuoteFreshness;
import com.tradeflow.service.TradeRejectedException.Code;
import com.tradeflow.service.TradingService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Arithmetic a learner can check before deciding. Nothing here changes an account, places an order,
 * predicts a price or recommends a trade.
 */
@Service
public class OrderEstimateService {

    private static final BigDecimal ZERO = new BigDecimal("0.00");
    private final TradingService trading;
    private final StockQuoteRepository quotes;
    private final QuoteFreshness freshness;

    public OrderEstimateService(TradingService trading, StockQuoteRepository quotes,
                                QuoteFreshness freshness) {
        this.trading = trading;
        this.quotes = quotes;
        this.freshness = freshness;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Preview preview(UUID owner, PreviewRequest request) {
        if (request == null || request.type() == null) {
            throw OrderTerms.invalid("Invalid order fields");
        }
        boolean market = request.type().equals("MARKET_BUY") || request.type().equals("MARKET_SELL");
        if (market && (request.limitPrice() != null || request.stopPrice() != null
                || request.trailAmount() != null || request.trailPercent() != null)) {
            throw OrderTerms.invalid("Invalid order fields");
        }
        // A market order validates like a limit order at a placeholder price.
        OrderTerms terms = OrderTerms.of(request.symbol(),
                market ? request.type().replace("MARKET", "LIMIT") : request.type(), request.quantity(),
                market ? BigDecimal.ONE : request.limitPrice(), request.stopPrice(),
                request.trailAmount(), request.trailPercent(), null, null,
                OffsetDateTime.now(ZoneOffset.UTC));
        PortfolioResponse account = trading.portfolio(owner);
        StockQuote quote = quotes.findById(terms.symbol()).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown stock symbol"));
        HoldingResponse holding = account.holdings().stream()
                .filter(item -> item.symbol().equals(terms.symbol())).findFirst().orElse(null);

        BigDecimal current = quote.getPrice();
        BigDecimal trigger = market ? null : terms.type() == OrderRules.Type.TRAILING_STOP
                ? OrderRules.trailingStop(current, terms.trailAmount(), terms.trailPercent(), quote.getTickSize())
                : terms.triggerPrice();
        boolean fillsNow = market || OrderRules.isEligible(terms.type(), current, trigger)
                && (terms.type() != OrderRules.Type.STOP_LIMIT || current.compareTo(terms.limitPrice()) >= 0);
        BigDecimal price = fillsNow ? current
                : terms.type() == OrderRules.Type.STOP_LIMIT ? terms.limitPrice() : trigger;
        PriceBasis basis = fillsNow ? PriceBasis.CURRENT_QUOTE
                : terms.limitPrice() != null ? PriceBasis.LIMIT_PRICE : PriceBasis.STOP_PRICE;

        int quantity = terms.quantity();
        BigDecimal shares = BigDecimal.valueOf(quantity);
        BigDecimal value = price.multiply(shares);
        int owned = holding == null ? 0 : holding.quantity();
        int availableShares = holding == null ? 0 : holding.availableQuantity();
        BigDecimal cost = holding == null ? ZERO : holding.costBasis();
        List<Issue> issues = new ArrayList<>();
        if (!market && !OrderRules.onTick(quote.getTickSize(), terms.limitPrice(), terms.stopPrice(),
                terms.trailAmount())) {
            issues.add(Issue.of(Code.INVALID_PRICE_STEP));
        }
        if (freshness.isStale(quote.getUpdatedAt())) {
            issues.add(Issue.of(Code.QUOTE_STALE));
        }

        if (terms.type().isBuy()) {
            BigDecimal shortfall = value.subtract(account.availableCash()).max(ZERO);
            if (shortfall.signum() > 0) {
                issues.add(Issue.of(Code.INSUFFICIENT_CASH));
            }
            BigDecimal newCost = cost.add(value);
            BigDecimal newQuantity = BigDecimal.valueOf((long) owned + quantity);
            BigDecimal valueAfter = current.multiply(newQuantity);
            // Equity moves only by the gap between the fill price and the current price.
            BigDecimal equityAfter = account.netWorth().add(current.subtract(price).multiply(shares));
            return new Preview(terms.symbol(), request.type(), quantity, current, quote.getUpdatedAt(),
                    price, basis, value, issues.isEmpty(), issues,
                    account.availableCash().divide(price, 0, RoundingMode.DOWN)
                            .min(BigDecimal.valueOf(TradingService.MAX_QUANTITY)).intValueExact(),
                    account.cashBalance(), account.reservedCash(), account.availableCash(),
                    account.availableCash().subtract(value), shortfall, 0,
                    owned, availableShares, (long) owned + quantity,
                    holding == null ? null : holding.averagePrice(),
                    newCost.divide(newQuantity, 4, RoundingMode.HALF_UP),
                    // Rounded up so that selling at this price can never be a loss.
                    newCost.divide(newQuantity, 2, RoundingMode.CEILING), null, null,
                    distance(trigger, current), PortfolioMetrics.percent(valueAfter, equityAfter),
                    "INR", "SIMULATED");
        }

        int missing = Math.max(0, quantity - availableShares);
        if (missing > 0) {
            issues.add(Issue.of(Code.INSUFFICIENT_SHARES));
        }
        boolean owns = quantity <= owned;
        BigDecimal allocated = owns ? Holding.costOf(quantity, owned, cost) : null;
        BigDecimal realized = owns ? value.subtract(allocated) : null;
        int remaining = Math.max(0, owned - quantity);
        BigDecimal equityAfter = account.netWorth().add(price.subtract(current).multiply(shares));
        return new Preview(terms.symbol(), request.type(), quantity, current, quote.getUpdatedAt(),
                price, basis, value, issues.isEmpty(), issues,
                Math.min(availableShares, TradingService.MAX_QUANTITY),
                account.cashBalance(), account.reservedCash(), account.availableCash(),
                account.availableCash().add(value), ZERO, missing,
                owned, availableShares, remaining, holding == null ? null : holding.averagePrice(),
                remaining == 0 || !owns ? null : cost.subtract(allocated)
                        .divide(BigDecimal.valueOf(remaining), 4, RoundingMode.HALF_UP),
                holding == null ? null : cost.divide(BigDecimal.valueOf(owned), 2, RoundingMode.CEILING),
                realized, owns ? PortfolioMetrics.percent(realized, allocated) : null,
                distance(trigger, current), owns ? PortfolioMetrics.percent(
                        current.multiply(BigDecimal.valueOf(remaining)), equityAfter) : null,
                "INR", "SIMULATED");
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RiskReward riskReward(UUID owner, RiskRewardRequest request) {
        if (request == null || request.entryPrice() == null || request.stopPrice() == null
                || request.targetPrice() == null) {
            throw OrderTerms.invalid("Invalid order fields");
        }
        // Reuse the price and quantity rules; the symbol is irrelevant to this arithmetic.
        OrderTerms entry = terms(request.quantity(), request.entryPrice());
        BigDecimal stop = terms(request.quantity(), request.stopPrice()).limitPrice();
        BigDecimal target = terms(request.quantity(), request.targetPrice()).limitPrice();
        if (stop.compareTo(entry.limitPrice()) >= 0 || target.compareTo(entry.limitPrice()) <= 0) {
            throw OrderTerms.invalid("Stop must be below and target above the entry price");
        }
        BigDecimal shares = BigDecimal.valueOf(entry.quantity());
        BigDecimal risk = entry.limitPrice().subtract(stop);
        BigDecimal reward = target.subtract(entry.limitPrice());
        return new RiskReward(entry.limitPrice().multiply(shares), risk, reward, risk.multiply(shares),
                reward.multiply(shares), reward.divide(risk, 2, RoundingMode.HALF_UP),
                PortfolioMetrics.percent(risk, risk.add(reward)),
                PortfolioMetrics.percent(risk.multiply(shares), trading.portfolio(owner).netWorth()), "INR");
    }

    private static OrderTerms terms(BigDecimal quantity, BigDecimal price) {
        return OrderTerms.of("ANY", "LIMIT_BUY", quantity, price, null, null, null, null, null,
                OffsetDateTime.now(ZoneOffset.UTC));
    }

    private static BigDecimal distance(BigDecimal trigger, BigDecimal current) {
        return trigger == null ? null : PortfolioMetrics.percent(trigger.subtract(current), current);
    }

    public enum PriceBasis {
        /** The order would fill now. */
        CURRENT_QUOTE,
        /** The worst price this order accepts. */
        LIMIT_PRICE,
        /** Only an estimate: a stop sells at the next quote, which can be lower. */
        STOP_PRICE
    }

    /** @param type MARKET_BUY, MARKET_SELL or any conditional order type */
    public record PreviewRequest(String symbol, String type, BigDecimal quantity, BigDecimal limitPrice,
                                 BigDecimal stopPrice, BigDecimal trailAmount, BigDecimal trailPercent) {
    }

    public record Issue(String code, String message) {
        static Issue of(Code code) {
            return new Issue(code.name(), code.message());
        }
    }

    /**
     * @param executable            no issue would stop this order from being accepted
     * @param cashAfter             available cash after the fill; negative by the shortfall
     * @param averageCostAfter      null when the position would be closed
     * @param breakEvenPrice        lowest whole-paisa sale price without a loss (this model has no fees)
     * @param triggerDistancePercent how far the price must move to reach the order's trigger
     * @param allocationAfterPercent this stock's share of account equity after the fill
     */
    public record Preview(String symbol, String type, int quantity, BigDecimal currentPrice,
                          Instant quoteUpdatedAt, BigDecimal estimatedPrice, PriceBasis priceBasis,
                          BigDecimal estimatedValue, boolean executable, List<Issue> issues,
                          int maxQuantity, BigDecimal cashBalance, BigDecimal reservedCash,
                          BigDecimal availableCash, BigDecimal cashAfter, BigDecimal cashShortfall,
                          int shareShortfall, int ownedQuantity, int availableQuantity,
                          long quantityAfter, BigDecimal averageCostBefore, BigDecimal averageCostAfter,
                          BigDecimal breakEvenPrice, BigDecimal estimatedRealizedPnl,
                          BigDecimal estimatedReturnPercent, BigDecimal triggerDistancePercent,
                          BigDecimal allocationAfterPercent, String currency, String marketDataMode) {
    }

    public record RiskRewardRequest(BigDecimal quantity, BigDecimal entryPrice, BigDecimal stopPrice,
                                    BigDecimal targetPrice) {
    }

    /** @param breakEvenWinRatePercent share of such trades that must win for the total to be zero */
    public record RiskReward(BigDecimal positionValue, BigDecimal riskPerShare, BigDecimal rewardPerShare,
                             BigDecimal totalRisk, BigDecimal totalReward, BigDecimal rewardToRiskRatio,
                             BigDecimal breakEvenWinRatePercent, BigDecimal riskPercentOfEquity,
                             String currency) {
    }
}
