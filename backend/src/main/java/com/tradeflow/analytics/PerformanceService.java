package com.tradeflow.analytics;

import com.tradeflow.dto.HoldingResponse;
import com.tradeflow.dto.PortfolioResponse;
import com.tradeflow.service.TradingService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/** Account performance measures. A measure without enough real data is null, never zero. */
@Service
public class PerformanceService {

    private static final BigDecimal ZERO = new BigDecimal("0.00");
    private final TradingService trading;
    private final PortfolioSnapshots snapshots;
    private final JdbcTemplate jdbc;

    public PerformanceService(TradingService trading, PortfolioSnapshots snapshots, JdbcTemplate jdbc) {
        this.trading = trading;
        this.snapshots = snapshots;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Performance performance(UUID traderId, String range) {
        int days = switch (range) {
            case "1D" -> 1;
            case "7D" -> 7;
            case "30D" -> 30;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid range");
        };
        PortfolioResponse account = trading.portfolio(traderId);
        Instant now = Instant.now();
        var history = snapshots.history(traderId, now.minus(days, ChronoUnit.DAYS), now);
        Comparator<HoldingResponse> byReturn = Comparator.comparing(HoldingResponse::unrealizedReturnPercent,
                Comparator.nullsFirst(Comparator.naturalOrder()));
        var holdings = account.holdings();
        return new Performance(now, range, account.netWorth(), account.realizedPnl(),
                account.unrealizedPnl(), account.totalPnl(), account.totalReturnPercent(),
                day(traderId, account.netWorth(), now), drawdown(history),
                holdings.stream().max(byReturn).map(PerformanceService::ranked).orElse(null),
                holdings.stream().min(byReturn).map(PerformanceService::ranked).orElse(null),
                closedPositions(traderId), diversification(account), "INR");
    }

    /** Change since the last snapshot taken before today's 00:00 UTC, if one is less than a day older. */
    private DayChange day(UUID traderId, BigDecimal netWorth, Instant now) {
        Instant midnight = now.truncatedTo(ChronoUnit.DAYS);
        return snapshots.latestBefore(traderId, midnight, midnight.minus(1, ChronoUnit.DAYS))
                .map(reference -> {
                    BigDecimal change = netWorth.subtract(reference.netWorth());
                    return new DayChange(change, PortfolioMetrics.percent(change, reference.netWorth()),
                            reference.capturedAt());
                }).orElse(null);
    }

    /** Largest fall from an earlier recorded peak, as a percentage of that peak. */
    private static BigDecimal drawdown(List<PortfolioSnapshots.Sample> history) {
        if (history.size() < 2) {
            return null;
        }
        BigDecimal peak = ZERO;
        BigDecimal deepest = ZERO;
        for (var sample : history) {
            peak = peak.max(sample.netWorth());
            BigDecimal fall = PortfolioMetrics.percent(peak.subtract(sample.netWorth()), peak);
            deepest = fall == null ? deepest : deepest.max(fall);
        }
        return deepest;
    }

    private static RankedHolding ranked(HoldingResponse holding) {
        return new RankedHolding(holding.symbol(), holding.unrealizedPnl(), holding.unrealizedReturnPercent());
    }

    /**
     * A closed position runs from the first share bought to the last share sold. Its result is the sum
     * of every sale in between, so selling in three parts counts once, and a position that is still
     * open is not counted at all.
     */
    private ClosedPositions closedPositions(UUID traderId) {
        return jdbc.queryForObject("""
                WITH ledger AS (
                    SELECT symbol, executed_at, side, id, realized_pnl,
                        SUM(CASE WHEN side = 'BUY' THEN quantity ELSE -quantity END) OVER (
                            PARTITION BY symbol
                            ORDER BY executed_at, CASE WHEN side = 'BUY' THEN 0 ELSE 1 END, id
                            ROWS UNBOUNDED PRECEDING) AS held
                    FROM paper_trades WHERE trader_id = ?
                ), numbered AS (
                    SELECT symbol, realized_pnl, held,
                        COALESCE(SUM(CASE WHEN held = 0 THEN 1 ELSE 0 END) OVER (
                            PARTITION BY symbol
                            ORDER BY executed_at, CASE WHEN side = 'BUY' THEN 0 ELSE 1 END, id
                            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS position_number
                    FROM ledger
                ), closed AS (
                    SELECT SUM(realized_pnl) AS pnl FROM numbered
                    GROUP BY symbol, position_number
                    HAVING MIN(held) = 0
                )
                SELECT COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END), 0) AS wins,
                    COALESCE(SUM(CASE WHEN pnl < 0 THEN 1 ELSE 0 END), 0) AS losses,
                    COALESCE(SUM(CASE WHEN pnl > 0 THEN pnl ELSE 0 END), 0) AS profit,
                    COALESCE(SUM(CASE WHEN pnl < 0 THEN -pnl ELSE 0 END), 0) AS loss
                FROM closed
                """, (row, index) -> {
            long total = row.getLong("total");
            long wins = row.getLong("wins");
            long losses = row.getLong("losses");
            BigDecimal profit = row.getBigDecimal("profit").setScale(2, RoundingMode.HALF_UP);
            BigDecimal loss = row.getBigDecimal("loss").setScale(2, RoundingMode.HALF_UP);
            return new ClosedPositions(total, wins, losses, total - wins - losses,
                    PortfolioMetrics.winRate(wins, total), average(profit, wins), average(loss, losses),
                    profit, loss, loss.signum() == 0 ? null : profit.divide(loss, 2, RoundingMode.HALF_UP));
        }, traderId);
    }

    private static BigDecimal average(BigDecimal amount, long count) {
        return count == 0 ? null : amount.divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP);
    }

    private static Diversification diversification(PortfolioResponse account) {
        if (account.holdingsValue().signum() == 0) {
            return new Diversification(0, null, null, PortfolioMetrics.percent(
                    account.cashBalance(), account.netWorth()));
        }
        BigDecimal squares = BigDecimal.ZERO;
        BigDecimal largest = BigDecimal.ZERO;
        for (HoldingResponse holding : account.holdings()) {
            squares = squares.add(holding.marketValue().pow(2));
            largest = largest.max(holding.marketValue());
        }
        return new Diversification(account.holdings().size(),
                PortfolioMetrics.percent(largest, account.netWorth()),
                account.holdingsValue().pow(2).divide(squares, 2, RoundingMode.HALF_UP),
                PortfolioMetrics.percent(account.cashBalance(), account.netWorth()));
    }

    /** @param day null until a snapshot from the previous UTC day exists */
    public record Performance(Instant asOf, String range, BigDecimal netWorth, BigDecimal realizedPnl,
                              BigDecimal unrealizedPnl, BigDecimal totalPnl, BigDecimal totalReturnPercent,
                              DayChange day, BigDecimal maxDrawdownPercent, RankedHolding bestHolding,
                              RankedHolding worstHolding, ClosedPositions closedPositions,
                              Diversification diversification, String currency) {
    }

    public record DayChange(BigDecimal amount, BigDecimal percent, Instant referenceAt) {
    }

    public record RankedHolding(String symbol, BigDecimal unrealizedPnl, BigDecimal returnPercent) {
    }

    /**
     * @param averageLoss  a positive amount
     * @param profitFactor total profit divided by total loss; null when nothing has been lost
     */
    public record ClosedPositions(long total, long wins, long losses, long breakeven, BigDecimal winRate,
                                  BigDecimal averageProfit, BigDecimal averageLoss, BigDecimal totalProfit,
                                  BigDecimal totalLoss, BigDecimal profitFactor) {
    }

    /**
     * @param effectiveHoldings the number of equally sized holdings with the same concentration
     *                          (inverse Herfindahl index of holding weights); cash is excluded
     */
    public record Diversification(int holdings, BigDecimal largestHoldingPercent,
                                  BigDecimal effectiveHoldings, BigDecimal cashPercent) {
    }
}
