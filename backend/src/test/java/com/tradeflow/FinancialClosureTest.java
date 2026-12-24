package com.tradeflow;

import com.tradeflow.dto.TradeRequest;
import com.tradeflow.dto.TradeExecutionResponse;
import com.tradeflow.entity.PaperTrade.Side;
import com.tradeflow.orders.ConditionalOrderService.ModifyRequest;
import com.tradeflow.orders.Order;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Figures worked out by hand, failed-transaction rollback, and races around confirmation. */
class FinancialClosureTest extends EngineTestBase {

    @Test
    void handCalculatedPartialSalesReconcileToThePaisa() {
        UUID a = account();
        String s = quote("33.33");
        buy(a, s, 3);                       // 99.99
        price(s, "40.01");
        buy(a, s, 4);                       // 160.04, so 7 shares cost 260.03
        same("37.1471", reconcile(a).holdings().get(0).averagePrice());
        price(s, "50.55");
        same("26.81", trade(a, Side.SELL, s, 2).trade().realizedPnl());   // 101.10 - 260.03 * 2/7
        same("185.74", reconcile(a).holdings().get(0).costBasis());
        price(s, "30.10");
        same("-21.14", trade(a, Side.SELL, s, 3).trade().realizedPnl());  // 90.30 - 185.74 * 3/5
        var p = reconcile(a);
        same("74.30", p.investedAmount());
        same("-14.10", p.unrealizedPnl());  // 60.20 - 74.30
        same("99931.37", p.cashBalance());
        price(s, "41.00");
        same("7.70", trade(a, Side.SELL, s, 2).trade().realizedPnl());    // the whole remaining basis
        p = reconcile(a);
        assertTrue(p.holdings().isEmpty());
        same("13.37", p.realizedPnl());
        same("100013.37", p.cashBalance());
    }

    @Test
    void aFailedWriteRollsBackCashSharesAndOrderTogether() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 5);
        Order pending = order(a, s, "LIMIT_BUY", 10, "95", null);
        var before = reconcile(a);
        price(s, "94");
        // The trade row is written last, after cash and shares have changed in the same transaction.
        jdbc.execute("ALTER TABLE paper_trades ADD CONSTRAINT test_refuse CHECK (symbol <> '" + s + "') "
                + (LocalPostgresCustomizer.URL == null ? "NOCHECK" : "NOT VALID"));
        try {
            assertThrows(RuntimeException.class, () -> buy(a, s, 1));
            assertThrows(RuntimeException.class, () -> trade(a, Side.SELL, s, 5));
            processor.processPending();
        } finally {
            jdbc.execute("ALTER TABLE paper_trades DROP CONSTRAINT test_refuse");
        }
        var after = reconcile(a);
        assertEquals(0, before.cashBalance().compareTo(after.cashBalance()));
        same("950", after.reservedCash());
        assertEquals(5, after.holdings().get(0).quantity());
        assertEquals("PENDING", orders.get(a, pending.id()).status());
        processor.processPending();
        assertEquals("FILLED", orders.get(a, pending.id()).status());
        assertEquals(2, trades(a));
        reconcile(a);
    }

    @Test
    void aGuardedTradeNeverFillsAtAnotherPriceWhileQuotesMove() throws Exception {
        UUID a = account();
        String s = quote("100");
        List<Callable<?>> tasks = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            Side side = i % 2 == 0 ? Side.BUY : Side.SELL;
            tasks.add(() -> {
                for (int n = 0; n < 12; n++) {
                    try {
                        TradeExecutionResponse fill = trading.execute(a,
                                new TradeRequest(s, 1, money("100.10")), side, UUID.randomUUID());
                        same("100.10", fill.trade().unitPrice());
                    } catch (com.tradeflow.service.TradeRejectedException refused) {
                        // Price moved, or nothing to sell yet.
                    }
                }
                return null;
            });
        }
        tasks.add(() -> {
            for (int n = 0; n < 40; n++) price(s, n % 2 == 0 ? "100.10" : "99.90");
            return null;
        });
        for (Object result : together(tasks)) assertEquals(null, result);
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM paper_trades WHERE trader_id = ? AND unit_price <> 100.10",
                Integer.class, a));
        reconcile(a);
    }

    @Test
    void changedPriceIsRefusedOverHttpInBothDirectionsWithoutUsingTheKey() {
        UUID a = account();
        String s = quote("100.10");
        for (String moved : new String[]{"100.11", "100.09"}) {
            price(s, moved);
            var reply = call(a, HttpMethod.POST, "/trades/buy", Map.of("symbol", s, "quantity", 1, "expectedPrice", 100.1));
            assertEquals(409, reply.status().value());
            assertEquals("QUOTE_CHANGED", reply.body().path("code").asString());
        }
        price(s, "100.10");
        assertEquals(201, call(a, HttpMethod.POST, "/trades/buy",
                Map.of("symbol", s, "quantity", 1, "expectedPrice", 100.1)).status().value());
        assertEquals(1, trades(a));
        reconcile(a);
    }

    @Test
    void modifyAndFillNeverMixTheirTerms() throws Exception {
        String s = quote("100");
        for (int round = 0; round < 15; round++) {
            UUID a = account();
            price(s, "100");
            Order o = order(a, s, "LIMIT_BUY", 10, "95", null);
            price(s, "94");
            together(List.of(() -> orders.modify(a, o.id(), new ModifyRequest(BigDecimal.valueOf(20),
                    money("90"), null, null, null, null, null)), () -> orders.evaluate(a, o.id())));
            Order result = orders.get(a, o.id());
            var p = reconcile(a);
            if (result.status().equals("FILLED")) {
                assertEquals(10, result.quantity());
                same("99060", p.cashBalance());
                same("0", p.reservedCash());
            } else {
                assertEquals(20, result.quantity());
                same("1800", p.reservedCash());
                assertEquals(0, trades(a));
            }
        }
    }

    @Test
    void marketAndConditionalOrdersCannotSpendTheSameCash() throws Exception {
        String s = quote("100");
        for (int round = 0; round < 10; round++) {
            UUID a = account();
            var results = together(List.of(
                    () -> buy(a, s, 600), () -> order(a, s, "LIMIT_BUY", 600, "99", null).status(),
                    () -> buy(a, s, 600), () -> order(a, s, "LIMIT_BUY", 600, "99", null).status()));
            assertEquals(1, results.stream().filter(r -> r instanceof TradeExecutionResponse
                    || "PENDING".equals(r)).count());
            reconcile(a);
        }
    }
}
