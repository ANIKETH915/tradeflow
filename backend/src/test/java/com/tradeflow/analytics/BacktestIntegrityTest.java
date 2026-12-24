package com.tradeflow.analytics;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;

class BacktestIntegrityTest {

    private static List<TechnicalIndicators.PricePoint> walk(long seed, int size) {
        Random random = new Random(seed);
        List<TechnicalIndicators.PricePoint> points = new ArrayList<>();
        long paise = 50_000;
        for (int i = 0; i < size; i++) {
            paise = Math.max(100, paise + random.nextInt(4001) - 2000);
            points.add(new TechnicalIndicators.PricePoint(Instant.EPOCH.plusSeconds(300L * i), BigDecimal.valueOf(paise, 2)));
        }
        return points;
    }

    /** Hiding the future must not change the past: any look-ahead would break this. */
    @Test
    void decisionsNeverDependOnLaterPrices() {
        for (var strategy : BacktestEngine.Strategy.values()) {
            int fills = 0;
            for (long seed = 1; seed <= 5; seed++) {
                var points = walk(seed, 250);
                var full = BacktestEngine.run(points, strategy, new BigDecimal("100000"));
                fills += full.fills().size();
                for (int cut = 30; cut < 250; cut += 17) {
                    var part = BacktestEngine.run(points.subList(0, cut), strategy, new BigDecimal("100000"));
                    assertEquals(full.fills().subList(0, part.fills().size()), part.fills());
                    assertEquals(full.equity().subList(0, cut), part.equity());
                }
            }
            assertTrue(fills >= 5, strategy + " traded too rarely for this check to mean anything");
        }
    }

    /** Replays the reported fills by hand and compares cash, equity and the trade summary. */
    @Test
    void equityAndSummaryFollowFromTheFills() {
        for (var strategy : BacktestEngine.Strategy.values()) {
            var points = walk(9, 400);
            var result = BacktestEngine.run(points, strategy, new BigDecimal("100000"));
            BigDecimal cash = new BigDecimal("100000");
            long shares = 0;
            int next = 0, closed = 0, wins = 0, exposed = 0;
            BigDecimal entry = null;
            for (int i = 0; i < points.size(); i++) {
                var point = points.get(i);
                if (next < result.fills().size() && result.fills().get(next).time().equals(point.time())) {
                    var fill = result.fills().get(next++);
                    assertEquals(point.price(), fill.price());
                    assertEquals(shares == 0 ? "BUY" : "SELL", fill.side());
                    BigDecimal value = fill.price().multiply(BigDecimal.valueOf(fill.quantity()));
                    if (shares == 0) {
                        cash = cash.subtract(value);
                        shares = fill.quantity();
                        entry = fill.price();
                        // Whole-share sizing: all affordable shares and no borrowing.
                        assertTrue(cash.signum() >= 0 && cash.compareTo(fill.price()) < 0);
                    } else {
                        assertEquals(shares, fill.quantity());
                        cash = cash.add(value);
                        shares = 0;
                        closed++;
                        if (fill.price().compareTo(entry) > 0) wins++;
                    }
                }
                if (shares > 0) exposed++;
                assertEquals(0, cash.add(point.price().multiply(BigDecimal.valueOf(shares)))
                        .compareTo(result.equity().get(i).value()));
            }
            assertEquals(closed, result.summary().closedTrades());
            assertEquals(wins, result.summary().winningTrades());
            assertEquals(shares, result.summary().openShares());
            assertEquals(0, cash.compareTo(result.summary().finalCash()));
            assertEquals(Math.round(exposed * 25d), Math.round(result.summary().exposurePercent().doubleValue() * 100));
        }
    }

    /** Textbook formulas recomputed from scratch at every point, in floating point. */
    @Test
    void indicatorsMatchDirectFormulas() {
        var points = walk(4, 120);
        double[] p = points.stream().mapToDouble(point -> point.price().doubleValue()).toArray();
        var sma = TechnicalIndicators.sma(points, 20);
        var ema = TechnicalIndicators.ema(points, 20);
        var rsi = TechnicalIndicators.rsi(points, 14);
        assertEquals(101, sma.size());
        assertEquals(101, ema.size());
        assertEquals(106, rsi.size());
        double average = 0;
        for (int i = 19; i < p.length; i++) {
            double sum = 0;
            for (int j = i - 19; j <= i; j++) sum += p[j];
            average = i == 19 ? sum / 20 : average + 2.0 / 21 * (p[i] - average);
            assertEquals(sum / 20, sma.get(i - 19).value().doubleValue(), 1e-6);
            assertEquals(average, ema.get(i - 19).value().doubleValue(), 1e-6);
        }
        double gain = 0, loss = 0;
        for (int i = 1; i < p.length; i++) {
            double up = Math.max(0, p[i] - p[i - 1]), down = Math.max(0, p[i - 1] - p[i]);
            if (i <= 14) {
                gain += up / 14;
                loss += down / 14;
            } else {
                gain = (gain * 13 + up) / 14;
                loss = (loss * 13 + down) / 14;
            }
            if (i >= 14) assertEquals(100 - 100 / (1 + gain / loss), rsi.get(i - 14).value().doubleValue(), 1e-6);
        }
    }
}
