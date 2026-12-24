package com.tradeflow.analytics;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class PortfolioSnapshots {
    private final JdbcTemplate jdbc;

    public PortfolioSnapshots(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // A single INSERT/SELECT reads a consistent statement-level account valuation.
    // The unique bucket prevents duplicate samples, including from an overlapping instance. No historical values are invented.
    @Transactional
    public int capture(Instant now) {
        long bucket = Math.floorDiv(now.getEpochSecond(), 300);
        int inserted = jdbc.update("""
                INSERT INTO portfolio_snapshots
                    (trader_id, sample_bucket, captured_at, cash_balance,
                     holdings_value, cost_basis)
                SELECT a.trader_id, CAST(? AS BIGINT), CAST(? AS TIMESTAMP WITH TIME ZONE),
                       a.cash_balance,
                       COALESCE(SUM(h.quantity * q.price), 0),
                       COALESCE(SUM(h.cost_basis), 0)
                FROM paper_accounts a
                LEFT JOIN holdings h ON h.trader_id = a.trader_id
                LEFT JOIN stock_quotes q ON q.symbol = h.symbol
                WHERE NOT EXISTS (
                    SELECT 1 FROM portfolio_snapshots s
                    WHERE s.trader_id = a.trader_id AND s.sample_bucket = ?
                )
                GROUP BY a.trader_id, a.cash_balance
                ON CONFLICT DO NOTHING
                """, bucket, Timestamp.from(now), bucket);
        jdbc.update("DELETE FROM portfolio_snapshots WHERE captured_at < ?",
                Timestamp.from(now.minus(30, ChronoUnit.DAYS)));
        return inserted;
    }

    public List<Sample> history(UUID traderId, Instant since, Instant until) {
        return jdbc.query("""
                SELECT captured_at, cash_balance, holdings_value, cost_basis
                FROM portfolio_snapshots
                WHERE trader_id = ? AND captured_at >= ? AND captured_at <= ?
                ORDER BY captured_at ASC
                """, PortfolioSnapshots::sample, traderId, Timestamp.from(since), Timestamp.from(until));
    }

    public Optional<Sample> latestBefore(UUID traderId, Instant before, Instant notOlderThan) {
        return jdbc.query("""
                SELECT captured_at, cash_balance, holdings_value, cost_basis
                FROM portfolio_snapshots
                WHERE trader_id = ? AND sample_bucket <= ? AND captured_at < ? AND captured_at >= ?
                ORDER BY sample_bucket DESC LIMIT 1
                """, PortfolioSnapshots::sample, traderId, Math.floorDiv(before.getEpochSecond(), 300),
                Timestamp.from(before), Timestamp.from(notOlderThan)).stream().findFirst();
    }

    private static Sample sample(ResultSet rs, int row) throws SQLException {
        BigDecimal cash = rs.getBigDecimal("cash_balance");
        BigDecimal holdings = rs.getBigDecimal("holdings_value");
        return new Sample(rs.getTimestamp("captured_at").toInstant(), cash, holdings,
                cash.add(holdings), rs.getBigDecimal("cost_basis"));
    }

    public record Sample(Instant capturedAt, BigDecimal cashBalance,
                         BigDecimal holdingsValue, BigDecimal netWorth, BigDecimal costBasis) {
    }
}
