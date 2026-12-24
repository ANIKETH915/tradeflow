package com.tradeflow;

import com.tradeflow.analytics.PerformanceService;
import com.tradeflow.entity.PaperTrade;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class PerformanceTest extends EngineTestBase {

    @Autowired private PerformanceService performance;

    private void sell(UUID a, String s, int n) {
        trade(a, PaperTrade.Side.SELL, s, n);
    }

    @Test
    void emptyAccountHasNoInventedMeasures() {
        var p = performance.performance(account(), "30D");
        assertNull(p.day());
        assertNull(p.maxDrawdownPercent());
        assertNull(p.bestHolding());
        assertEquals(0, p.closedPositions().total());
        assertNull(p.closedPositions().winRate());
        assertNull(p.closedPositions().profitFactor());
        assertNull(p.diversification().effectiveHoldings());
        same("100", p.diversification().cashPercent());
    }

    @Test
    void partialSalesCountAsOnePositionAndOpenPositionsAreExcluded() {
        UUID a = account();
        String s = quote("100");
        String t = quote("50");
        // Position 1: two sales, -10 and +60, one winner of +50.
        buy(a, s, 3);
        price(s, "90");
        sell(a, s, 1);
        price(s, "130");
        sell(a, s, 2);
        // Position 2 in the same stock: -20.
        buy(a, s, 2);
        price(s, "120");
        sell(a, s, 2);
        // Position 3 in another stock: -5, then a partly sold position that is still open.
        buy(a, t, 1);
        price(t, "45");
        sell(a, t, 1);
        buy(a, t, 4);
        price(t, "60");
        sell(a, t, 1);
        var c = performance.performance(a, "7D").closedPositions();
        assertEquals(3, c.total());
        assertEquals(1, c.wins());
        assertEquals(2, c.losses());
        same("33.33", c.winRate());
        same("50", c.averageProfit());
        same("12.50", c.averageLoss());
        same("2", c.profitFactor());
        reconcile(a);
    }

    @Test
    void drawdownDayChangeAndConcentrationUseRecordedValues() {
        UUID a = account();
        String s = quote("100");
        String t = quote("100");
        buy(a, s, 300);
        buy(a, t, 100);
        price(s, "110");
        price(t, "95");
        Instant midnight = Instant.now().truncatedTo(ChronoUnit.DAYS);
        int[] values = {100_000, 104_000, 98_800, 101_000};
        for (int i = 0; i < values.length; i++) {
            Instant at = midnight.minusSeconds(300L * (values.length - i));
            jdbc.update("INSERT INTO portfolio_snapshots VALUES (?, ?, ?, ?, 0, 0)", a,
                    Math.floorDiv(at.getEpochSecond(), 300), Timestamp.from(at), values[i]);
        }
        var p = performance.performance(a, "7D");
        same("5", p.maxDrawdownPercent());
        // Equity is 60000 + 33000 + 9500 = 102500, against 101000 before midnight.
        same("1500", p.day().amount());
        same("1.49", p.day().percent());
        assertEquals(s, p.bestHolding().symbol());
        same("-5", p.worstHolding().returnPercent());
        same("32.20", p.diversification().largestHoldingPercent());
        // 42500^2 / (33000^2 + 9500^2) = 1.5316...
        same("1.53", p.diversification().effectiveHoldings());
        assertEquals(400, call(a, HttpMethod.GET, "/portfolio/performance?range=1Y", null).status().value());
        assertEquals(401, call(null, HttpMethod.GET, "/portfolio/performance", null).status().value());
    }
}
