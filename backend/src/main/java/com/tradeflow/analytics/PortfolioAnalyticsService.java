package com.tradeflow.analytics;

import com.tradeflow.dto.PortfolioResponse;
import com.tradeflow.entity.PaperTrade;
import com.tradeflow.repository.PaperTradeRepository;
import com.tradeflow.service.TradingService;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Service
public class PortfolioAnalyticsService {
    private final TradingService trading;
    private final PortfolioSnapshots snapshots;
    private final PaperTradeRepository trades;
    private final JdbcTemplate jdbc;

    public PortfolioAnalyticsService(TradingService trading, PortfolioSnapshots snapshots,
                                     PaperTradeRepository trades, JdbcTemplate jdbc) {
        this.trading = trading;
        this.snapshots = snapshots;
        this.trades = trades;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Analytics analytics(UUID traderId, String range) {
        int days = switch (range) {
            case "1D" -> 1;
            case "7D" -> 7;
            case "30D" -> 30;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid range");
        };
        // One database snapshot covers the valuation, trade statistics and history.
        PortfolioResponse current = trading.portfolio(traderId);
        Instant now = Instant.now();
        Stats stats = jdbc.queryForObject("""
                SELECT COUNT(*) AS total_trades,
                    COALESCE(SUM(CASE WHEN side = 'SELL' THEN 1 ELSE 0 END), 0) AS sells,
                    COALESCE(SUM(CASE WHEN side = 'SELL' AND realized_pnl > 0
                        THEN 1 ELSE 0 END), 0) AS wins,
                    COALESCE(SUM(CASE WHEN side = 'SELL' AND realized_pnl < 0
                        THEN 1 ELSE 0 END), 0) AS losses
                FROM paper_trades WHERE trader_id = ?
                """, (rs, row) -> {
            long sells = rs.getLong("sells");
            long wins = rs.getLong("wins");
            long losses = rs.getLong("losses");
            return new Stats(rs.getLong("total_trades"), sells, wins, losses,
                    sells - wins - losses, PortfolioMetrics.winRate(wins, sells));
        }, traderId);
        List<SymbolResult> ranked = jdbc.query("""
                SELECT symbol, SUM(realized_pnl) AS pnl
                FROM paper_trades WHERE trader_id = ? AND side = 'SELL'
                GROUP BY symbol ORDER BY pnl DESC, symbol ASC LIMIT 1
                """, (rs, row) -> new SymbolResult(rs.getString("symbol"),
                rs.getBigDecimal("pnl")), traderId);
        List<Allocation> allocation = current.holdings().stream()
                .map(h -> new Allocation(h.symbol(), h.marketValue(),
                        PortfolioMetrics.percent(h.marketValue(), current.netWorth())))
                .toList();
        return new Analytics(now, range, current, PortfolioMetrics.returnPercent(current.netWorth()),
                PortfolioMetrics.percent(current.cashBalance(), current.netWorth()),
                stats, ranked.isEmpty() ? null : ranked.get(0), allocation,
                snapshots.history(traderId, now.minus(days, ChronoUnit.DAYS), now));
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public ExportFile exportReport(UUID traderId, String report, String range) {
        if ("portfolio".equals(report)) {
            Analytics result = analytics(traderId, range);
            StringBuilder csv = new StringBuilder(
                    "kind,captured_at,cash_balance_inr,holdings_value_inr,net_worth_inr,cost_basis_inr\r\n");
            for (PortfolioSnapshots.Sample sample : result.history()) {
                appendSample(csv, "RECORDED", sample.capturedAt(), sample.cashBalance(),
                        sample.holdingsValue(), sample.netWorth(), sample.costBasis());
            }
            PortfolioResponse p = result.current();
            appendSample(csv, "CURRENT", result.asOf(), p.cashBalance(), p.holdingsValue(),
                    p.netWorth(), p.investedAmount());
            return new ExportFile(csv.toString(), false);
        }
        if (!"trades".equals(report)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid report");
        }
        trading.portfolio(traderId);
        StringBuilder csv = new StringBuilder(
                "id,executed_at,symbol,side,quantity,unit_price_inr,total_amount_inr,realized_pnl_inr\r\n");
        var page = trades.findAllByTraderId(traderId, PageRequest.of(0, 1000,
                Sort.by(Sort.Order.desc("executedAt"), Sort.Order.desc("id"))));
        for (PaperTrade trade : page.getContent()) {
            csv.append(trade.getId()).append(',').append(trade.getExecutedAt()).append(',')
                    .append(PortfolioMetrics.csvText(trade.getSymbol())).append(',')
                    .append(trade.getSide()).append(',').append(trade.getQuantity()).append(',')
                    .append(trade.getUnitPrice().toPlainString()).append(',')
                    .append(trade.getTotalAmount().toPlainString()).append(',')
                    .append(trade.getRealizedPnl().toPlainString()).append("\r\n");
        }
        return new ExportFile(csv.toString(), page.hasNext());
    }

    public record ExportFile(String csv, boolean truncated) {
    }

    private void appendSample(StringBuilder csv, String kind, Instant time, BigDecimal cash,
                              BigDecimal holdings, BigDecimal netWorth, BigDecimal cost) {
        csv.append(kind).append(',').append(time).append(',').append(cash.toPlainString())
                .append(',').append(holdings.toPlainString()).append(',')
                .append(netWorth.toPlainString()).append(',').append(cost.toPlainString())
                .append("\r\n");
    }

    public record Stats(long totalTrades, long sellTrades, long wins, long losses,
                        long breakeven, BigDecimal winRate) {
    }

    public record SymbolResult(String symbol, BigDecimal realizedPnl) {
    }

    public record Allocation(String symbol, BigDecimal marketValue, BigDecimal percent) {
    }

    public record Analytics(Instant asOf, String range, PortfolioResponse current,
                            BigDecimal returnPercent, BigDecimal cashPercent, Stats stats,
                            SymbolResult bestRealizedSymbol, List<Allocation> allocation,
                            List<PortfolioSnapshots.Sample> history) {
    }
}
