package com.tradeflow.service;

import com.tradeflow.dto.HoldingResponse;
import com.tradeflow.dto.PortfolioResponse;
import com.tradeflow.dto.TradeExecutionResponse;
import com.tradeflow.dto.TradeHistoryResponse;
import com.tradeflow.dto.TradeRequest;
import com.tradeflow.dto.TradeResponse;
import com.tradeflow.entity.Holding;
import com.tradeflow.entity.PaperAccount;
import com.tradeflow.entity.PaperTrade;
import com.tradeflow.entity.StockQuote;
import com.tradeflow.orders.Reservations;
import com.tradeflow.repository.HoldingRepository;
import com.tradeflow.repository.PaperAccountRepository;
import com.tradeflow.repository.PaperTradeRepository;
import com.tradeflow.repository.StockQuoteRepository;
import com.tradeflow.service.TradeRejectedException.Code;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static com.tradeflow.analytics.PortfolioMetrics.percent;

/**
 * The only code that moves cash and shares.
 *
 * <p>Money is BigDecimal at two decimals. Prices are whole paise and quantities whole shares, so
 * trade totals are exact; the only rounding is the cost allocated to a partial sale. Locks are always
 * taken in the order account, quote, order, which keeps concurrent trades free of deadlocks.
 */
@Service
public class TradingService {
    public static final int MAX_QUANTITY = 1_000_000;
    public static final BigDecimal MAX_MONEY = new BigDecimal("99999999999999999.99");
    private static final BigDecimal ZERO = new BigDecimal("0.00");
    private final PaperAccountRepository accounts;
    private final StockQuoteRepository quotes;
    private final HoldingRepository holdings;
    private final PaperTradeRepository trades;
    private final Reservations reservations;
    private final QuoteFreshness freshness;

    public TradingService(PaperAccountRepository accounts, StockQuoteRepository quotes,
                          HoldingRepository holdings, PaperTradeRepository trades,
                          Reservations reservations, QuoteFreshness freshness) {
        this.accounts = accounts;
        this.quotes = quotes;
        this.holdings = holdings;
        this.trades = trades;
        this.reservations = reservations;
        this.freshness = freshness;
    }

    /** Execute a market order. A repeated key returns the first result and never trades again. */
    @Transactional
    public TradeExecutionResponse execute(UUID traderId, TradeRequest request,
                                          PaperTrade.Side side, UUID requestKey) {
        PaperAccount account = lockedAccount(traderId);
        if (request == null || request.symbol() == null || request.quantity() == null
                || request.quantity() < 1 || request.quantity() > MAX_QUANTITY || side == null) {
            throw failure(HttpStatus.BAD_REQUEST, "Invalid trade request");
        }
        String symbol = request.symbol().toUpperCase(Locale.ROOT);
        if (requestKey != null) {
            var previous = trades.findByTraderIdAndRequestKey(traderId, requestKey);
            if (previous.isPresent()) {
                PaperTrade trade = previous.get();
                if (!trade.getSymbol().equals(symbol) || trade.getSide() != side
                        || trade.getQuantity() != request.quantity()) {
                    throw failure(HttpStatus.CONFLICT, "Request ID already used for a different trade");
                }
                return new TradeExecutionResponse(
                        TradeResponse.from(trade), trade.getResultingCash(), "INR");
            }
        }
        StockQuote quote = lockQuote(symbol);
        freshness.requireFresh(quote.getUpdatedAt());
        if (request.expectedPrice() != null && request.expectedPrice().compareTo(quote.getPrice()) != 0) {
            throw new TradeRejectedException(Code.QUOTE_CHANGED,
                    "Expected " + request.expectedPrice().toPlainString() + " but the price is now "
                            + quote.getPrice().toPlainString() + ".");
        }
        PaperTrade trade = settle(account, traderId, quote, request.quantity(), side, null);
        if (requestKey != null) {
            trade.recordRequest(requestKey, account.getCashBalance());
        }
        trade = trades.save(trade);
        return new TradeExecutionResponse(TradeResponse.from(trade), account.getCashBalance(), "INR");
    }

    /**
     * Fill a pending order at the locked quote, using the resources it reserved.
     * Called only from an order transaction that already holds the account and quote locks.
     */
    @Transactional(propagation = Propagation.MANDATORY, noRollbackFor = TradeRejectedException.class)
    public TradeResponse executeOrder(UUID traderId, StockQuote quote, int quantity,
                                      PaperTrade.Side side, UUID reservationKey) {
        // A rejection is raised before any mutation, so the caller may record it and commit.
        PaperTrade trade = settle(lockedAccount(traderId), traderId, quote, quantity, side, reservationKey);
        return TradeResponse.from(trades.saveAndFlush(trade));
    }

    /** Lock the executable quote until the surrounding transaction ends. */
    @Transactional(propagation = Propagation.MANDATORY)
    public StockQuote lockQuote(String symbol) {
        return quotes.findExecutable(symbol)
                .orElseThrow(() -> failure(HttpStatus.NOT_FOUND, "Unknown stock symbol"));
    }

    private PaperTrade settle(PaperAccount account, UUID traderId, StockQuote quote, int quantity,
                              PaperTrade.Side side, UUID reservationKey) {
        String symbol = quote.getSymbol();
        BigDecimal price = quote.getPrice();
        BigDecimal total = price.multiply(BigDecimal.valueOf(quantity));
        if (total.compareTo(MAX_MONEY) > 0) {
            throw new TradeRejectedException(Code.AMOUNT_LIMIT, null);
        }
        Holding holding = holdings.findByTraderIdAndSymbol(traderId, symbol).orElse(null);
        BigDecimal realized = ZERO;

        if (side == PaperTrade.Side.BUY) {
            requireCash(account.getCashBalance(), reservations.cash(traderId, reservationKey), total);
            if (holding == null) {
                holdings.save(new Holding(traderId, symbol, quantity, total));
            } else {
                if ((long) holding.getQuantity() + quantity > Integer.MAX_VALUE
                        || holding.getCostBasis().add(total).compareTo(MAX_MONEY) > 0) {
                    throw new TradeRejectedException(Code.HOLDING_LIMIT, null);
                }
                holding.add(quantity, total);
            }
            account.debit(total);
        } else {
            requireShares(holding == null ? 0 : holding.getQuantity(),
                    reservations.shares(traderId, symbol, reservationKey), quantity);
            if (account.getCashBalance().add(total).compareTo(MAX_MONEY) > 0) {
                throw new TradeRejectedException(Code.CASH_LIMIT, null);
            }
            realized = total.subtract(holding.remove(quantity));
            if (holding.getQuantity() == 0) holdings.delete(holding);
            account.credit(total);
        }
        return new PaperTrade(traderId, symbol, side, quantity, price, total, realized);
    }

    public static void requireCash(BigDecimal cash, BigDecimal reserved, BigDecimal needed) {
        BigDecimal available = cash.subtract(reserved);
        if (available.compareTo(needed) < 0) {
            throw new TradeRejectedException(Code.INSUFFICIENT_CASH,
                    "Needs INR " + needed.toPlainString() + "; INR " + available.max(ZERO).toPlainString()
                            + " is available and INR " + reserved.toPlainString()
                            + " is reserved by pending orders.");
        }
    }

    public static void requireShares(int owned, int reserved, int needed) {
        if (owned - reserved < needed) {
            throw new TradeRejectedException(Code.INSUFFICIENT_SHARES,
                    "Needs " + needed + " shares; " + Math.max(0, owned - reserved)
                            + " available and " + reserved + " reserved by pending orders.");
        }
    }

    @Transactional(readOnly = true)
    public TradeExecutionResponse receipt(UUID traderId, UUID key) {
        PaperTrade trade = trades.findByTraderIdAndRequestKey(traderId, key)
                .orElseThrow(() -> failure(HttpStatus.NOT_FOUND, "Receipt not found"));
        return new TradeExecutionResponse(
                TradeResponse.from(trade), trade.getResultingCash(), "INR");
    }

    /** Values the account from one database snapshot, so it never blocks or is torn by a trade. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PortfolioResponse portfolio(UUID traderId) {
        PaperAccount account = accounts.findById(traderId)
                .orElseThrow(() -> failure(HttpStatus.UNAUTHORIZED, "Account unavailable"));
        List<Holding> positions = holdings.findAllByTraderIdOrderBySymbolAsc(traderId);
        Map<String, StockQuote> prices = new HashMap<>();
        quotes.findAllById(positions.stream().map(Holding::getSymbol).toList())
                .forEach(quote -> prices.put(quote.getSymbol(), quote));
        BigDecimal invested = ZERO;
        BigDecimal value = ZERO;
        for (Holding position : positions) {
            StockQuote quote = prices.get(position.getSymbol());
            if (quote == null) throw failure(HttpStatus.INTERNAL_SERVER_ERROR, "Holding quote unavailable");
            invested = invested.add(position.getCostBasis());
            value = value.add(quote.getPrice().multiply(BigDecimal.valueOf(position.getQuantity())));
        }
        BigDecimal cash = account.getCashBalance();
        BigDecimal netWorth = cash.add(value);
        Map<String, Integer> reservedShares = reservations.sharesBySymbol(traderId);
        List<HoldingResponse> items = new ArrayList<>();
        for (Holding position : positions) {
            StockQuote quote = prices.get(position.getSymbol());
            BigDecimal cost = position.getCostBasis();
            BigDecimal quantity = BigDecimal.valueOf(position.getQuantity());
            BigDecimal marketValue = quote.getPrice().multiply(quantity);
            BigDecimal unrealized = marketValue.subtract(cost);
            int reserved = reservedShares.getOrDefault(position.getSymbol(), 0);
            items.add(new HoldingResponse(position.getSymbol(), quote.getCompanyName(), position.getQuantity(),
                    cost.divide(quantity, 4, RoundingMode.HALF_UP), cost, quote.getPrice(),
                    marketValue, unrealized,
                    Math.max(0, position.getQuantity() - reserved), reserved,
                    percent(unrealized, cost), percent(marketValue, netWorth)));
        }
        BigDecimal realized = Optional.ofNullable(trades.sumRealizedPnl(traderId)).orElse(ZERO);
        BigDecimal unrealized = value.subtract(invested);
        BigDecimal reservedCash = reservations.cash(traderId, null);
        BigDecimal total = realized.add(unrealized);
        return new PortfolioResponse(cash, invested, value, netWorth, realized, unrealized, total,
                "INR", List.copyOf(items), cash.subtract(reservedCash).max(ZERO), reservedCash,
                percent(total, PaperAccount.STARTING_CASH));
    }

    @Transactional(readOnly = true)
    public TradeHistoryResponse history(UUID traderId, int page, int size, String symbol,
                                        PaperTrade.Side side) {
        if (!accounts.existsById(traderId)) throw failure(HttpStatus.UNAUTHORIZED, "Account unavailable");
        if (page < 0 || page > 100_000 || size < 1 || size > 100) {
            throw failure(HttpStatus.BAD_REQUEST, "Invalid pagination");
        }
        Specification<PaperTrade> filter = (trade, query, where) -> where.equal(trade.get("traderId"), traderId);
        if (symbol != null) {
            String normalized = symbol.strip().toUpperCase(Locale.ROOT);
            filter = filter.and((trade, query, where) -> where.equal(trade.get("symbol"), normalized));
        }
        if (side != null) {
            filter = filter.and((trade, query, where) -> where.equal(trade.get("side"), side));
        }
        var results = trades.findAll(filter,
                PageRequest.of(page, size, Sort.by(Sort.Order.desc("executedAt"), Sort.Order.desc("id"))));
        return new TradeHistoryResponse(results.map(TradeResponse::from).getContent(), page, size,
                results.getTotalElements(), results.getTotalPages());
    }

    private PaperAccount lockedAccount(UUID id) {
        return accounts.findLockedByTraderId(id)
                .orElseThrow(() -> failure(HttpStatus.UNAUTHORIZED, "Account unavailable"));
    }

    private static ResponseStatusException failure(HttpStatus status, String message) {
        return new ResponseStatusException(status, message);
    }
}
