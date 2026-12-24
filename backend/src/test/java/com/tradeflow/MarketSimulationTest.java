package com.tradeflow;

import com.tradeflow.market.PriceModel;
import com.tradeflow.service.MarketSimulationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.*;

class MarketSimulationTest extends EngineTestBase {

    @Autowired private MarketSimulationService simulation;

    private static PriceModel.Instrument instrument(BigDecimal price, double change, int volatility, String reference) {
        return new PriceModel.Instrument(price, BigDecimal.valueOf(change), volatility, new BigDecimal("0.05"),
                BigDecimal.ONE, reference == null ? null : new BigDecimal(reference));
    }

    @Test
    void everyStepRespectsTheLimitTickAndMinimum() {
        Random random = new Random(3);
        for (String start : List.of("17850.00", "17891.37", "123.45", "9.98", "1.02", "1.00")) {
            BigDecimal price = new BigDecimal(start);
            double change = 0;
            for (int i = 0; i < 5_000; i++) {
                BigDecimal next = PriceModel.next(instrument(price, change, 50, start), random.nextGaussian() * 3);
                assertTrue(next.subtract(price).abs().compareTo(price.multiply(PriceModel.MAX_STEP)) <= 0, price + " to " + next);
                assertTrue(next.compareTo(BigDecimal.ONE) >= 0);
                assertTrue(next.compareTo(price) == 0
                        || next.remainder(new BigDecimal("0.05")).signum() == 0, next.toString());
                change = next.subtract(price).doubleValue() / price.doubleValue() * 100;
                price = next;
            }
        }
    }

    @Test
    void aYearOfStepsHasNoSystematicDriftAndVolatilityFollowsTheInstrument() {
        double[] deviation = new double[2];
        int[] volatility = {12, 24};
        for (int k = 0; k < 2; k++) {
            Random random = new Random(11);
            double sum = 0, squares = 0;
            BigDecimal price = new BigDecimal("10000.00");
            double change = 0;
            int n = 105_120;
            for (int i = 0; i < n; i++) {
                BigDecimal next = PriceModel.next(instrument(price, change, volatility[k], "10000"), random.nextGaussian());
                double r = next.doubleValue() / price.doubleValue() - 1;
                squares += r * r;
                sum += Math.log(next.doubleValue() / 10_000);
                change = r * 100;
                price = next;
            }
            deviation[k] = Math.sqrt(squares / n) * 10_000;
            assertTrue(Math.abs(sum / n) < 0.06, "mean log level " + sum / n);
        }
        assertEquals(12, deviation[0], 1.2);
        assertEquals(24, deviation[1], 2.4);
    }

    @Test
    void overlappingInstancesTakeOneStepAndASeedRepeatsIt() throws Exception {
        String s = quote("100");
        Instant now = Instant.now().plusSeconds(400);
        List<Callable<?>> tasks = new ArrayList<>();
        for (int i = 0; i < 4; i++) tasks.add(() -> simulation.advance(now));
        assertEquals(1, together(tasks).stream().filter(count -> (Integer) count > 0).count());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM market_price_history WHERE symbol = ?", Integer.class, s));
        BigDecimal first = jdbc.queryForObject("SELECT price FROM stock_quotes WHERE symbol = ?", BigDecimal.class, s);
        jdbc.update("DELETE FROM market_price_history WHERE symbol = ?", s);
        price(s, "100");
        jdbc.update("UPDATE stock_quotes SET last_change_percent = 0 WHERE symbol = ?", s);
        simulation.advance(now);
        assertEquals(first, jdbc.queryForObject("SELECT price FROM stock_quotes WHERE symbol = ?", BigDecimal.class, s));
        assertEquals(0, simulation.advance(now.plusSeconds(60)));
    }
}
