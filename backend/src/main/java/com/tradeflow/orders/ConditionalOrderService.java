package com.tradeflow.orders;

import com.tradeflow.dto.TradeResponse;
import com.tradeflow.entity.Holding;
import com.tradeflow.entity.PaperAccount;
import com.tradeflow.entity.PaperTrade;
import com.tradeflow.entity.StockQuote;
import com.tradeflow.repository.HoldingRepository;
import com.tradeflow.repository.PaperAccountRepository;
import com.tradeflow.service.QuoteFreshness;
import com.tradeflow.service.TradeRejectedException;
import com.tradeflow.service.TradeRejectedException.Code;
import com.tradeflow.service.TradingService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Places, edits, cancels and fills conditional orders.
 *
 * <p>Every change takes the account lock, then the quote, then the order row, and re-reads the order
 * under that lock. A cancel and a fill therefore run one after the other, and whichever is second sees
 * a completed order.
 */
@Service
public class ConditionalOrderService {

    private static final int MAX_PENDING = 50;
    private static final Set<String> STATUSES =
            Set.of("PENDING", "FILLED", "REJECTED", "CANCELLED", "EXPIRED", OrderStore.COMPLETED);
    private final OrderStore store;
    private final Reservations reservations;
    private final PaperAccountRepository accounts;
    private final HoldingRepository holdings;
    private final TradingService trading;
    private final QuoteFreshness freshness;

    public ConditionalOrderService(OrderStore store, Reservations reservations,
                                   PaperAccountRepository accounts, HoldingRepository holdings,
                                   TradingService trading, QuoteFreshness freshness) {
        this.store = store;
        this.reservations = reservations;
        this.accounts = accounts;
        this.holdings = holdings;
        this.trading = trading;
        this.freshness = freshness;
    }

    /** Original contract: only the three original types and four original statuses. */
    @Transactional(readOnly = true)
    public List<Order> list(UUID owner) {
        requireAccount(owner);
        return store.basicList(owner).stream().map(Order::forBasicContract).toList();
    }

    @Transactional(readOnly = true)
    public OrderPage page(UUID owner, String status, String symbol, int page, int size) {
        requireAccount(owner);
        if (page < 0 || page > 100_000 || size < 1 || size > 100) {
            throw failure(HttpStatus.BAD_REQUEST, "Invalid pagination");
        }
        if (status != null && !STATUSES.contains(status)) {
            throw failure(HttpStatus.BAD_REQUEST, "Invalid order status");
        }
        var result = store.page(owner, status,
                symbol == null ? null : symbol.strip().toUpperCase(Locale.ROOT), page, size);
        return new OrderPage(result.items(), page, size, result.total(),
                (int) ((result.total() + size - 1) / size));
    }

    @Transactional(readOnly = true)
    public Order get(UUID owner, UUID id) {
        return required(store.find(owner, id));
    }

    /** Original contract: one target price, good until cancelled. */
    @Transactional
    public Order create(UUID owner, Request request) {
        if (request == null || request.id() == null || request.targetPrice() == null) {
            throw OrderTerms.invalid("Invalid order fields");
        }
        boolean stop = "STOP_LOSS".equals(request.type());
        OrderTerms terms = OrderTerms.of(request.symbol(), request.type(), request.quantity(),
                stop ? null : request.targetPrice(), stop ? request.targetPrice() : null,
                null, null, null, null, now());
        return place(owner, request.id(), terms).forBasicContract();
    }

    @Transactional
    public Order create(UUID owner, PlaceRequest request) {
        if (request == null || request.id() == null) {
            throw OrderTerms.invalid("Invalid order fields");
        }
        return place(owner, request.id(), OrderTerms.of(request.symbol(), request.type(),
                request.quantity(), request.limitPrice(), request.stopPrice(), request.trailAmount(),
                request.trailPercent(), request.timeInForce(), request.expiresAt(), now()));
    }

    private Order place(UUID owner, UUID id, OrderTerms terms) {
        PaperAccount account = lockAccount(owner);
        Order previous = store.find(owner, id);
        if (previous != null) {
            requireSameRequest(owner, previous, terms);
            return previous;
        }
        requireRoomFor(owner, 1);
        StockQuote quote = trading.lockQuote(terms.symbol());
        OffsetDateTime now = now();
        requireTick(quote, terms.limitPrice(), terms.stopPrice(), terms.trailAmount());
        BigDecimal price = quote.getPrice();
        boolean trailing = terms.type() == OrderRules.Type.TRAILING_STOP;
        BigDecimal trigger = trailing
                ? OrderRules.trailingStop(price, terms.trailAmount(), terms.trailPercent(), quote.getTickSize())
                : terms.triggerPrice();
        // An order that fills at once pays the quote, not its limit, so it needs no reservation.
        boolean stale = freshness.isStale(quote.getUpdatedAt());
        boolean fillsNow = !stale
                && OrderRules.isEligible(terms.type(), price, trigger)
                && (terms.type() != OrderRules.Type.STOP_LIMIT || price.compareTo(terms.limitPrice()) >= 0);
        TradeRejectedException shortfall = fillsNow ? null : shortfall(owner, account, terms, null);
        store.insert(owner, id, terms, trigger, trailing ? price : null, null,
                !fillsNow && shortfall == null, now);
        if (shortfall != null) {
            store.reject(owner, id, shortfall.getCode().message(), now);
        } else {
            // Same staleness decision as above, or an order placed without a reservation could stay pending.
            advance(owner, store.lock(owner, id), quote, stale, now);
        }
        return store.find(owner, id);
    }

    /**
     * A take-profit limit sell and a stop-loss on the same shares. The two legs share one
     * reservation, and filling either one cancels the other.
     */
    @Transactional
    public ExitPlan createExitPlan(UUID owner, ExitPlanRequest request) {
        if (request == null || request.id() == null) {
            throw OrderTerms.invalid("Invalid order fields");
        }
        OffsetDateTime now = now();
        OrderTerms takeProfit = OrderTerms.of(request.symbol(), "LIMIT_SELL", request.quantity(),
                request.takeProfitPrice(), null, null, null, request.timeInForce(), request.expiresAt(), now);
        OrderTerms stopLoss = OrderTerms.of(request.symbol(), "STOP_LOSS", request.quantity(),
                null, request.stopPrice(), null, null, request.timeInForce(), request.expiresAt(), now);
        PaperAccount account = lockAccount(owner);
        UUID profitId = OrderStore.takeProfitId(request.id());
        UUID stopId = OrderStore.stopLossId(request.id());
        Order previous = store.find(owner, profitId);
        if (previous != null) {
            requireSameRequest(owner, previous, takeProfit);
            requireSameRequest(owner, store.find(owner, stopId), stopLoss);
            return new ExitPlan(request.id(), previous, store.find(owner, stopId));
        }
        requireRoomFor(owner, 2);
        StockQuote quote = trading.lockQuote(takeProfit.symbol());
        requireTick(quote, takeProfit.limitPrice(), stopLoss.stopPrice());
        freshness.requireFresh(quote.getUpdatedAt());
        if (stopLoss.stopPrice().compareTo(quote.getPrice()) >= 0
                || takeProfit.limitPrice().compareTo(quote.getPrice()) <= 0) {
            throw new TradeRejectedException(Code.INVALID_EXIT_PRICES,
                    "The current simulated price is " + quote.getPrice().toPlainString() + ".");
        }
        TradeRejectedException shortfall = shortfall(owner, account, takeProfit, null);
        if (shortfall != null) {
            throw shortfall;
        }
        store.insert(owner, profitId, takeProfit, takeProfit.limitPrice(), null, request.id(), true, now);
        store.insert(owner, stopId, stopLoss, stopLoss.stopPrice(), null, request.id(), true, now);
        return new ExitPlan(request.id(), store.find(owner, profitId), store.find(owner, stopId));
    }

    /** Change a pending order. Omitted fields keep their value; the reservation moves with the terms. */
    @Transactional
    public Order modify(UUID owner, UUID id, ModifyRequest change) {
        if (change == null) {
            throw OrderTerms.invalid("Invalid order fields");
        }
        PaperAccount account = lockAccount(owner);
        StockQuote quote = trading.lockQuote(required(store.find(owner, id)).symbol());
        Order order = store.lock(owner, id);
        OffsetDateTime now = now();
        if (!order.isPending() || order.isExpired(now)) {
            throw new TradeRejectedException(Code.ORDER_NOT_PENDING, null);
        }
        if (order.exitPlanId() != null && (change.quantity() != null || change.timeInForce() != null
                || change.expiresAt() != null)) {
            throw new TradeRejectedException(Code.LINKED_ORDER, null);
        }
        if (order.triggeredAt() != null && change.stopPrice() != null) {
            throw OrderTerms.invalid("The stop was already reached; only the limit price can change");
        }
        boolean switchTrail = change.trailAmount() != null || change.trailPercent() != null;
        boolean keepExpiry = change.timeInForce() == null && change.expiresAt() == null;
        OrderTerms terms = OrderTerms.of(order.symbol(), order.type().name(),
                change.quantity() == null ? BigDecimal.valueOf(order.quantity()) : change.quantity(),
                change.limitPrice() == null ? order.limitPrice() : change.limitPrice(),
                change.stopPrice() != null ? change.stopPrice()
                        : order.type() == OrderRules.Type.TRAILING_STOP ? null : order.stopPrice(),
                switchTrail ? change.trailAmount() : order.trailAmount(),
                switchTrail ? change.trailPercent() : order.trailPercent(),
                keepExpiry ? order.timeInForce()
                        : change.timeInForce() == null ? "GTD" : change.timeInForce(),
                // A pending DAY order still ends at the next 00:00 UTC, so its expiry is recomputed unchanged.
                !keepExpiry ? change.expiresAt()
                        : order.timeInForce().equals("GTD") ? order.expiresAt() : null, now);
        // Only a price that changes is checked, so an order from before this rule can still be edited.
        requireTick(quote, change.limitPrice(), change.stopPrice(), change.trailAmount());
        if (order.exitPlanId() != null) {
            requireExitOrder(owner, order, terms);
        }
        TradeRejectedException shortfall = shortfall(owner, account, terms, order.reservationKey());
        if (shortfall != null) {
            throw shortfall;
        }
        store.amend(owner, id, terms, order.type() == OrderRules.Type.TRAILING_STOP
                ? OrderRules.trailingStop(order.highWaterPrice(), terms.trailAmount(), terms.trailPercent(),
                        quote.getTickSize())
                : terms.triggerPrice());
        advance(owner, store.lock(owner, id), quote, freshness.isStale(quote.getUpdatedAt()), now);
        return store.find(owner, id);
    }

    @Transactional
    public Order cancel(UUID owner, UUID id) {
        lockAccount(owner);
        Order order = required(store.lock(owner, id));
        if (order.status().equals("CANCELLED")) {
            return order;
        }
        if (!order.isPending()) {
            throw failure(HttpStatus.CONFLICT, "Only pending orders can be cancelled");
        }
        OffsetDateTime now = now();
        store.close(owner, id, order.isExpired(now) ? "EXPIRED" : "CANCELLED", now);
        return store.find(owner, id);
    }

    /** @return true when the order completed */
    @Transactional
    public boolean evaluate(UUID owner, UUID id) {
        lockAccount(owner);
        Order order = store.find(owner, id);
        if (order == null || !order.isPending()) {
            return false;
        }
        StockQuote quote = trading.lockQuote(order.symbol());
        order = store.lock(owner, id);
        return order.isPending()
                && advance(owner, order, quote, freshness.isStale(quote.getUpdatedAt()), now());
    }

    /** Move a locked pending order as far as the locked quote allows. */
    private boolean advance(UUID owner, Order order, StockQuote quote, boolean stale, OffsetDateTime now) {
        if (order.isExpired(now)) {
            store.close(owner, order.id(), "EXPIRED", now);
            return true;
        }
        if (stale) {
            return false;
        }
        BigDecimal price = quote.getPrice();
        BigDecimal trigger = order.targetPrice();
        if (order.type() == OrderRules.Type.TRAILING_STOP && price.compareTo(order.highWaterPrice()) > 0) {
            trigger = OrderRules.trailingStop(price, order.trailAmount(), order.trailPercent(),
                    quote.getTickSize()).max(trigger);
            store.raiseTrailingStop(owner, order.id(), price, trigger);
        }
        if (order.triggeredAt() == null) {
            if (!OrderRules.isEligible(order.type(), price, trigger)) {
                return false;
            }
            if (order.type() == OrderRules.Type.STOP_LIMIT) {
                store.markTriggered(owner, order.id(), now);
            }
        }
        if (order.type() == OrderRules.Type.STOP_LIMIT && price.compareTo(order.limitPrice()) < 0) {
            return false;
        }
        fill(owner, order, quote, now);
        return true;
    }

    private void fill(UUID owner, Order order, StockQuote quote, OffsetDateTime now) {
        try {
            TradeResponse trade = trading.executeOrder(owner, quote, order.quantity(),
                    order.type().isBuy() ? PaperTrade.Side.BUY : PaperTrade.Side.SELL,
                    order.reservationKey());
            store.fill(owner, order.id(), trade.id(), trade.unitPrice(), now);
            if (order.exitPlanId() != null) {
                UUID profitId = OrderStore.takeProfitId(order.exitPlanId());
                Order other = store.lock(owner, order.id().equals(profitId)
                        ? OrderStore.stopLossId(order.exitPlanId()) : profitId);
                if (other != null && other.isPending()) {
                    store.close(owner, other.id(), "CANCELLED", now);
                }
            }
        } catch (TradeRejectedException rejection) {
            // Raised before any account change, so the rejection itself can be recorded.
            store.reject(owner, order.id(), rejection.getCode().message(), now);
        }
    }

    /** Null when the account can cover the order's worst case on top of its other reservations. */
    private TradeRejectedException shortfall(UUID owner, PaperAccount account, OrderTerms terms, UUID own) {
        try {
            if (terms.type().isBuy()) {
                TradingService.requireCash(account.getCashBalance(), reservations.cash(owner, own),
                        OrderStore.cost(terms));
            } else {
                TradingService.requireShares(
                        holdings.findByTraderIdAndSymbol(owner, terms.symbol())
                                .map(Holding::getQuantity).orElse(0),
                        reservations.shares(owner, terms.symbol(), own), terms.quantity());
            }
            return null;
        } catch (TradeRejectedException insufficient) {
            return insufficient;
        }
    }

    private void requireExitOrder(UUID owner, Order order, OrderTerms terms) {
        UUID profitId = OrderStore.takeProfitId(order.exitPlanId());
        boolean isProfit = order.id().equals(profitId);
        Order other = store.find(owner, isProfit ? OrderStore.stopLossId(order.exitPlanId()) : profitId);
        BigDecimal profit = isProfit ? terms.triggerPrice() : other.targetPrice();
        BigDecimal stop = isProfit ? other.targetPrice() : terms.triggerPrice();
        if (other.isPending() && stop.compareTo(profit) >= 0) {
            throw new TradeRejectedException(Code.INVALID_EXIT_PRICES, null);
        }
    }

    private static void requireTick(StockQuote quote, BigDecimal... prices) {
        if (!OrderRules.onTick(quote.getTickSize(), prices)) {
            throw new TradeRejectedException(Code.INVALID_PRICE_STEP,
                    "Prices of " + quote.getSymbol() + " move in steps of INR "
                            + quote.getTickSize().toPlainString() + ".");
        }
    }

    private void requireSameRequest(UUID owner, Order previous, OrderTerms terms) {
        String original = store.fingerprint(owner, previous.id());
        boolean same = original != null ? original.equals(terms.fingerprint())
                // Orders placed before fingerprints existed were never editable, so compare the row.
                : previous.symbol().equals(terms.symbol()) && previous.type() == terms.type()
                        && previous.quantity() == terms.quantity()
                        && previous.targetPrice().compareTo(terms.triggerPrice()) == 0;
        if (!same) {
            throw failure(HttpStatus.CONFLICT, "Request ID already used for a different order");
        }
    }

    private void requireRoomFor(UUID owner, int added) {
        if (store.pendingCount(owner) + added > MAX_PENDING) {
            throw failure(HttpStatus.CONFLICT, "Pending order limit reached (50)");
        }
    }

    private PaperAccount lockAccount(UUID owner) {
        return accounts.findLockedByTraderId(owner).orElseThrow(() ->
                failure(HttpStatus.UNAUTHORIZED, "Account unavailable"));
    }

    private void requireAccount(UUID owner) {
        if (!accounts.existsById(owner)) {
            throw failure(HttpStatus.UNAUTHORIZED, "Account unavailable");
        }
    }

    private static Order required(Order order) {
        if (order == null) {
            throw failure(HttpStatus.NOT_FOUND, "Order not found");
        }
        return order;
    }

    private static OffsetDateTime now() {
        return OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
    }

    private static ResponseStatusException failure(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }

    public record Request(UUID id, String symbol, String type, BigDecimal quantity,
                          BigDecimal targetPrice) {
    }

    public record PlaceRequest(UUID id, String symbol, String type, BigDecimal quantity,
                               BigDecimal limitPrice, BigDecimal stopPrice, BigDecimal trailAmount,
                               BigDecimal trailPercent, String timeInForce, OffsetDateTime expiresAt) {
    }

    public record ExitPlanRequest(UUID id, String symbol, BigDecimal quantity, BigDecimal takeProfitPrice,
                                  BigDecimal stopPrice, String timeInForce, OffsetDateTime expiresAt) {
    }

    public record ModifyRequest(BigDecimal quantity, BigDecimal limitPrice, BigDecimal stopPrice,
                                BigDecimal trailAmount, BigDecimal trailPercent, String timeInForce,
                                OffsetDateTime expiresAt) {
    }

    public record ExitPlan(UUID id, Order takeProfit, Order stopLoss) {
    }

    public record OrderPage(List<Order> items, int page, int size, long totalElements, int totalPages) {
    }
}
