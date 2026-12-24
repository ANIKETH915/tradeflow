package com.tradeflow;

import com.tradeflow.dto.TradeRequest;
import com.tradeflow.entity.PaperTrade;
import com.tradeflow.orders.ConditionalOrderService.ExitPlan;
import com.tradeflow.orders.ConditionalOrderService.ModifyRequest;
import com.tradeflow.orders.ConditionalOrderService.PlaceRequest;
import com.tradeflow.orders.Order;
import com.tradeflow.service.MarketSimulationService;
import com.tradeflow.service.TradeRejectedException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpMethod;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.*;

class OrderEngineTest extends EngineTestBase {

    @Autowired private MarketSimulationService simulation;

    private static ModifyRequest change(Integer quantity, String limit, String stop) {
        return new ModifyRequest(quantity == null ? null : BigDecimal.valueOf(quantity), money(limit),
                money(stop), null, null, null, null);
    }

    private static TradeRejectedException.Code code(org.junit.jupiter.api.function.Executable action) {
        return assertThrows(TradeRejectedException.class, action).getCode();
    }

    // Reservations

    @Test
    void pendingBuysCannotCommitTheSameCashTwice() {
        UUID a = account();
        String s = quote("100");
        assertEquals("PENDING", order(a, s, "LIMIT_BUY", 600, "90", null).status());
        var p = reconcile(a);
        same("54000", p.reservedCash());
        same("46000", p.availableCash());
        Order second = order(a, s, "LIMIT_BUY", 600, "90", null);
        assertEquals("REJECTED", second.status());
        assertEquals("Insufficient virtual cash", second.rejectionReason());
        assertEquals(TradeRejectedException.Code.INSUFFICIENT_CASH, code(() -> buy(a, s, 461)));
        buy(a, s, 460);
        same("0", reconcile(a).availableCash());
        price(s, "89.50");
        processor.processPending();
        // The reservation covered 90.00 a share; the unused 0.50 a share returns to available cash.
        same("300", reconcile(a).availableCash());
        same("0", trading.portfolio(a).reservedCash());
    }

    @Test
    void sellOrdersReserveSharesAndReleaseThemOnCancel() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 10);
        Order sell = order(a, s, "LIMIT_SELL", 7, "120", null);
        assertEquals("REJECTED", order(a, s, "STOP_LOSS", 4, null, "90").status());
        assertEquals(TradeRejectedException.Code.INSUFFICIENT_SHARES,
                code(() -> trade(a, PaperTrade.Side.SELL, s, 4)));
        trade(a, PaperTrade.Side.SELL, s, 3);
        orders.cancel(a, sell.id());
        assertEquals(7, reconcile(a).holdings().get(0).availableQuantity());
        trade(a, PaperTrade.Side.SELL, s, 7);
        assertTrue(reconcile(a).holdings().isEmpty());
    }

    @Test
    void ordersPlacedBeforeReservationsStillFillOnlyWithinAvailableFunds() {
        UUID a = account();
        String s = quote("100");
        Order legacy = order(a, s, "LIMIT_BUY", 900, "95", null);
        jdbc.update("UPDATE conditional_orders SET reserved_cash = 0, request_fingerprint = NULL WHERE id = ?", legacy.id());
        // A retry of a pre-upgrade request still finds its order.
        assertEquals(legacy.id(), orders.create(a, new PlaceRequest(legacy.id(), s, "LIMIT_BUY",
                BigDecimal.valueOf(900), money("95"), null, null, null, null, null)).id());
        order(a, s, "LIMIT_BUY", 200, "90", null);
        price(s, "94");
        processor.processPending();
        assertEquals("REJECTED", orders.get(a, legacy.id()).status());
        reconcile(a);
    }

    // Execution rules

    @Test
    void limitsFillAtTheirPriceOrBetterAndStopsAtTheMarket() {
        UUID a = account();
        String s = quote("100");
        same("100", order(a, s, "LIMIT_BUY", 3, "105", null).executionPrice());
        Order limit = order(a, s, "LIMIT_SELL", 1, "110", null);
        Order stop = order(a, s, "STOP_LOSS", 1, null, "95");
        price(s, "109.99");
        processor.processPending();
        assertEquals("PENDING", orders.get(a, limit.id()).status());
        price(s, "112");
        processor.processPending();
        same("112", orders.get(a, limit.id()).executionPrice());
        price(s, "88");
        processor.processPending();
        same("88", orders.get(a, stop.id()).executionPrice());
        reconcile(a);
    }

    @Test
    void stopLimitRestsBelowItsLimitThenFillsOnRecovery() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 5);
        Order o = order(a, s, "STOP_LIMIT", 5, "94", "95");
        price(s, "93");
        processor.processPending();
        o = orders.get(a, o.id());
        assertEquals("PENDING", o.status());
        assertNotNull(o.triggeredAt());
        assertEquals(5, trading.portfolio(a).holdings().get(0).reservedQuantity());
        price(s, "96");
        processor.processPending();
        o = orders.get(a, o.id());
        assertEquals("FILLED", o.status());
        same("96", o.executionPrice());
        same("-20", reconcile(a).realizedPnl());
        assertThrows(ResponseStatusException.class, () -> order(a, s, "STOP_LIMIT", 5, "96", "95"));
    }

    @Test
    void trailingStopRatchetsUpWithEveryRecordedPriceAndNeverDown() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 10);
        Order byAmount = orders.create(a, new PlaceRequest(UUID.randomUUID(), s, "TRAILING_STOP",
                BigDecimal.valueOf(4), null, null, money("7.5"), null, null, null));
        Order byPercent = orders.create(a, new PlaceRequest(UUID.randomUUID(), s, "TRAILING_STOP",
                BigDecimal.valueOf(6), null, null, null, money("3.33"), null, null));
        same("92.50", byAmount.stopPrice());
        same("96.65", byPercent.stopPrice());
        BigDecimal highest = new BigDecimal("100");
        Instant now = Instant.now();
        for (int i = 1; i <= 12; i++) {
            jdbc.update("UPDATE stock_quotes SET last_change_percent = 0 WHERE symbol = ?", s);
            simulation.advance(now.plusSeconds(301L * i));
            BigDecimal p = jdbc.queryForObject("SELECT price FROM stock_quotes WHERE symbol = ?", BigDecimal.class, s);
            highest = highest.max(p);
            Order o = orders.get(a, byPercent.id());
            assertEquals(0, highest.compareTo(o.highWaterPrice()));
            // Independent form of the same rule: the last multiple of 0.05 at or under high minus 3.33 percent.
            BigDecimal gap = highest.subtract(highest.multiply(new BigDecimal("0.0333"))).subtract(o.stopPrice());
            assertTrue(gap.signum() >= 0 && gap.compareTo(new BigDecimal("0.05")) < 0, () -> "gap " + gap);
            assertEquals(0, o.stopPrice().remainder(new BigDecimal("0.05")).signum());
            assertEquals(0, highest.subtract(new BigDecimal("7.5")).compareTo(orders.get(a, byAmount.id()).stopPrice()));
        }
        price(s, "50");
        processor.processPending();
        same("50", orders.get(a, byAmount.id()).executionPrice());
        same("50", orders.get(a, byPercent.id()).executionPrice());
        same("-500", reconcile(a).realizedPnl());
    }

    @Test
    void orderPricesFollowTheStocksPriceStep() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 10);
        var step = TradeRejectedException.Code.INVALID_PRICE_STEP;
        assertEquals(step, code(() -> order(a, s, "LIMIT_BUY", 1, "99.98", null)));
        assertEquals(step, code(() -> order(a, s, "STOP_LIMIT", 1, "95", "95.01")));
        assertEquals(step, code(() -> exitPlan(a, UUID.randomUUID(), s, 1, "110.02", "95")));
        assertEquals(step, code(() -> orders.create(a, new PlaceRequest(UUID.randomUUID(), s, "TRAILING_STOP",
                BigDecimal.ONE, null, null, money("2.03"), null, null, null))));
        Order placed = order(a, s, "LIMIT_BUY", 1, "99.95", null);
        assertEquals(step, code(() -> orders.modify(a, placed.id(),
                new ModifyRequest(null, money("99.91"), null, null, null, null, null))));
        var preview = call(a, HttpMethod.POST, "/orders/estimate/preview",
                Map.of("symbol", s, "type", "LIMIT_BUY", "quantity", 1, "limitPrice", 99.98));
        assertFalse(preview.body().path("executable").asBoolean());
        assertEquals("INVALID_PRICE_STEP", preview.body().path("issues").get(0).path("code").asString());
        // An order from before this rule keeps its price when something else changes.
        jdbc.update("UPDATE conditional_orders SET target_price = 99.93, reserved_cash = 99.93 WHERE id = ?", placed.id());
        Order changed = orders.modify(a, placed.id(),
                new ModifyRequest(money("2"), null, null, null, null, null, null));
        same("99.93", changed.limitPrice());
        assertEquals(2, changed.quantity());
        // Another stock may have a finer step.
        jdbc.update("UPDATE stock_quotes SET tick_size = 0.01 WHERE symbol = ?", s);
        assertEquals("PENDING", order(a, s, "LIMIT_BUY", 1, "99.98", null).status());
        reconcile(a);
    }

    @Test
    void exitPlanSharesOneReservationAndFillingOneLegCancelsTheOther() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 10);
        UUID id = UUID.randomUUID();
        ExitPlan plan = exitPlan(a, id, s, 10, "110", "95");
        assertEquals(10, reconcile(a).holdings().get(0).reservedQuantity());
        assertEquals(plan, exitPlan(a, id, s, 10, "110", "95"));
        assertThrows(ResponseStatusException.class, () -> exitPlan(a, id, s, 9, "110", "95"));
        assertEquals(TradeRejectedException.Code.INSUFFICIENT_SHARES,
                code(() -> exitPlan(a, UUID.randomUUID(), s, 1, "110", "95")));
        assertEquals(TradeRejectedException.Code.LINKED_ORDER,
                code(() -> orders.modify(a, plan.stopLoss().id(), change(5, null, null))));
        assertEquals(TradeRejectedException.Code.INVALID_EXIT_PRICES,
                code(() -> orders.modify(a, plan.stopLoss().id(), change(null, null, "110"))));
        same("96", orders.modify(a, plan.stopLoss().id(), change(null, null, "96")).stopPrice());
        price(s, "111");
        processor.processPending();
        assertEquals("FILLED", orders.get(a, plan.takeProfit().id()).status());
        assertEquals("CANCELLED", orders.get(a, plan.stopLoss().id()).status());
        price(s, "90");
        processor.processPending();
        assertEquals(2, trades(a));
        same("110", reconcile(a).realizedPnl());
    }

    @Test
    void cancellingOneExitLegKeepsTheOtherReserved() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 2);
        ExitPlan plan = exitPlan(a, UUID.randomUUID(), s, 2, "110", "95");
        orders.cancel(a, plan.takeProfit().id());
        assertEquals(0, reconcile(a).holdings().get(0).availableQuantity());
        price(s, "94");
        processor.processPending();
        assertEquals("FILLED", orders.get(a, plan.stopLoss().id()).status());
        reconcile(a);
    }

    @Test
    void cancellingAnExpiredOrderRecordsTheExpiry() {
        UUID a = account();
        Order o = orders.create(a, new PlaceRequest(UUID.randomUUID(), quote("100"), "LIMIT_BUY", BigDecimal.ONE,
                money("99"), null, null, null, "DAY", null));
        jdbc.update("UPDATE conditional_orders SET expires_at = ? WHERE id = ?",
                OffsetDateTime.now(ZoneOffset.UTC).minusSeconds(1), o.id());
        assertEquals("EXPIRED", orders.cancel(a, o.id()).status());
    }

    @Test
    void expiredOrdersReleaseCashAndNeverFill() {
        UUID a = account();
        String s = quote("100");
        Order o = orders.create(a, new PlaceRequest(UUID.randomUUID(), s, "LIMIT_BUY", BigDecimal.valueOf(1000),
                money("99"), null, null, null, "DAY", null));
        assertEquals(OffsetDateTime.now(ZoneOffset.UTC).toLocalDate().plusDays(1).atStartOfDay().atOffset(ZoneOffset.UTC)
                .toInstant(), o.expiresAt().toInstant());
        same("1000", trading.portfolio(a).availableCash());
        jdbc.update("UPDATE conditional_orders SET expires_at = ? WHERE id = ?",
                OffsetDateTime.now(ZoneOffset.UTC).minusSeconds(1), o.id());
        same("100000", trading.portfolio(a).availableCash());
        assertEquals(TradeRejectedException.Code.ORDER_NOT_PENDING,
                code(() -> orders.modify(a, o.id(), change(1, null, null))));
        price(s, "90");
        processor.processPending();
        assertEquals("EXPIRED", orders.get(a, o.id()).status());
        assertEquals(0, trades(a));
        // The original endpoint has no such status, so it reports the closest one it knows.
        var basic = call(a, HttpMethod.GET, "/conditional-orders", null).body();
        assertEquals("CANCELLED", basic.get(0).path("status").asString());
    }

    @Test
    void editingADayOrderKeepsItADayOrder() {
        UUID a = account();
        String s = quote("100");
        Order day = orders.create(a, new PlaceRequest(UUID.randomUUID(), s, "LIMIT_BUY", BigDecimal.TEN,
                money("90"), null, null, null, "DAY", null));
        Order edited = orders.modify(a, day.id(), change(20, null, null));
        assertEquals("DAY", edited.timeInForce());
        assertEquals(day.expiresAt().toInstant(), edited.expiresAt().toInstant());
        OffsetDateTime end = OffsetDateTime.now(ZoneOffset.UTC).plusDays(3).withNano(0);
        Order dated = orders.create(a, new PlaceRequest(UUID.randomUUID(), s, "LIMIT_BUY", BigDecimal.TEN,
                money("90"), null, null, null, "GTD", end));
        Order moved = orders.modify(a, dated.id(), change(5, null, null));
        assertEquals("GTD", moved.timeInForce());
        assertEquals(end.toInstant(), moved.expiresAt().toInstant());
    }

    @Test
    void modifyMovesTheReservationAndARetryOfTheOriginalRequestStillMatches() {
        UUID a = account();
        String s = quote("100");
        UUID id = UUID.randomUUID();
        var request = new PlaceRequest(id, s, "LIMIT_BUY", BigDecimal.valueOf(10), money("90"),
                null, null, null, null, null);
        orders.create(a, request);
        orders.modify(a, id, change(20, "80", null));
        same("1600", trading.portfolio(a).reservedCash());
        assertEquals(20, orders.create(a, request).quantity());
        assertEquals(TradeRejectedException.Code.INSUFFICIENT_CASH,
                code(() -> orders.modify(a, id, change(5000, null, null))));
        same("1600", trading.portfolio(a).reservedCash());
        Order filled = orders.modify(a, id, change(null, "101", null));
        assertEquals("FILLED", filled.status());
        same("100", filled.executionPrice());
        same("98000", reconcile(a).cashBalance());
    }

    @Test
    void staleQuotesAreNotExecutable() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 1);
        Order o = order(a, s, "LIMIT_BUY", 1, "95", null);
        jdbc.update("UPDATE stock_quotes SET price = 90, updated_at = ? WHERE symbol = ?",
                OffsetDateTime.now(ZoneOffset.UTC).minusHours(1), s);
        assertEquals(TradeRejectedException.Code.QUOTE_STALE, code(() -> buy(a, s, 1)));
        processor.processPending();
        assertEquals("PENDING", orders.get(a, o.id()).status());
        price(s, "90");
        processor.processPending();
        assertEquals("FILLED", orders.get(a, o.id()).status());
    }

    @Test
    void expectedPriceGuardRefusesAChangedQuoteButNotAReplay() {
        UUID a = account();
        String s = quote("100");
        UUID key = UUID.randomUUID();
        var guarded = new TradeRequest(s, 1, money("100"));
        var first = trading.execute(a, guarded, PaperTrade.Side.BUY, key);
        price(s, "101");
        assertEquals(first.trade().id(), trading.execute(a, guarded, PaperTrade.Side.BUY, key).trade().id());
        assertEquals(TradeRejectedException.Code.QUOTE_CHANGED,
                code(() -> trading.execute(a, guarded, PaperTrade.Side.BUY, UUID.randomUUID())));
        assertEquals(1, trades(a));
    }

    @Test
    void oneFailingOrderDoesNotBlockTheQueue() {
        UUID a = account();
        String s = quote("100");
        List<UUID> ids = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            UUID owner = account();
            for (int n = 0; n < 45; n++) ids.add(order(owner, s, "LIMIT_BUY", 1, "95", null).id());
        }
        Order last = order(a, s, "LIMIT_BUY", 1, "95", null);
        price(s, "94");
        assertTrue(processor.processPending() >= 136);
        assertEquals("FILLED", orders.get(a, last.id()).status());
        assertEquals(135, jdbc.queryForObject("SELECT COUNT(*) FROM conditional_orders WHERE symbol = ? AND status = 'FILLED' AND trader_id <> ?",
                Integer.class, s, a));
    }

    // Concurrency

    @Test
    void cancelAndFillNeverBothSucceed() throws Exception {
        String s = quote("100");
        for (int round = 0; round < 15; round++) {
            UUID a = account();
            price(s, "100");
            Order o = order(a, s, "LIMIT_BUY", 1, "95", null);
            price(s, "94");
            together(List.of(() -> orders.cancel(a, o.id()), () -> orders.evaluate(a, o.id()),
                    () -> orders.evaluate(a, o.id())));
            String status = orders.get(a, o.id()).status();
            assertEquals(status.equals("FILLED") ? 1 : 0, trades(a), status);
            same("0", reconcile(a).reservedCash());
        }
    }

    @Test
    void simultaneousOrdersCannotOverReserveCashOrShares() throws Exception {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 10);
        List<Callable<?>> tasks = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            tasks.add(() -> order(a, s, "LIMIT_BUY", 500, "90", null).status());
            tasks.add(() -> order(a, s, "LIMIT_SELL", 4, "150", null).status());
        }
        var results = together(tasks);
        // 99,000 cash covers two 45,000 buys; ten shares cover two four-share sells.
        assertEquals(4, results.stream().filter("PENDING"::equals).count());
        var p = reconcile(a);
        same("90000", p.reservedCash());
        assertEquals(8, p.holdings().get(0).reservedQuantity());
    }

    @Test
    void mixedTradingDuringPriceStepsAndSnapshotsStaysConsistent() throws Exception {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 200);
        exitPlan(a, UUID.randomUUID(), s, 50, "100.10", "99.90");
        List<Callable<?>> tasks = new ArrayList<>();
        for (int worker = 0; worker < 6; worker++) {
            Random random = new Random(worker);
            tasks.add(() -> {
                for (int i = 0; i < 15; i++) {
                    int n = 1 + random.nextInt(60);
                    try {
                        switch (random.nextInt(4)) {
                            case 0 -> buy(a, s, n);
                            case 1 -> trade(a, PaperTrade.Side.SELL, s, n);
                            case 2 -> order(a, s, "LIMIT_BUY", n, "99.95", null);
                            default -> order(a, s, "STOP_LOSS", n, null, "99.95");
                        }
                    } catch (TradeRejectedException expected) {
                        // Running out of cash or shares is part of the scenario.
                    }
                }
                return null;
            });
        }
        tasks.add(() -> {
            for (int i = 0; i < 15; i++) {
                price(s, i % 2 == 0 ? "99.85" : "100.15");
                processor.processPending();
                reconcileSnapshot(a);
            }
            return null;
        });
        together(tasks);
        reconcile(a);
        assertEquals(jdbc.queryForObject("SELECT COUNT(*) FROM conditional_orders WHERE trader_id = ? AND status = 'FILLED'", Integer.class, a),
                jdbc.queryForObject("SELECT COUNT(DISTINCT trade_id) FROM conditional_orders WHERE trader_id = ?", Integer.class, a));
    }

    private void reconcileSnapshot(UUID a) {
        var p = trading.portfolio(a);
        assertEquals(0, p.totalPnl().compareTo(p.netWorth().subtract(new BigDecimal("100000"))));
    }

    @Test
    void randomLedgerMatchesAnIndependentIntegerModel() {
        UUID a = account();
        String s = quote("333.33");
        Random random = new Random(7);
        long cash = 10_000_000, basis = 0, realized = 0;
        int held = 0;
        for (int i = 0; i < 150; i++) {
            long paise = 10_000 + random.nextInt(50_000);
            price(s, BigDecimal.valueOf(paise, 2).toPlainString());
            int n = 1 + random.nextInt(40);
            boolean buying = random.nextInt(5) < 2;
            boolean allowed = buying ? n * paise <= cash : n <= held;
            try {
                trade(a, buying ? PaperTrade.Side.BUY : PaperTrade.Side.SELL, s, n);
                assertTrue(allowed);
                if (buying) {
                    cash -= n * paise;
                    basis += n * paise;
                    held += n;
                } else {
                    long cost = n == held ? basis : (2 * basis * n + held) / (2L * held);
                    cash += n * paise;
                    basis -= cost;
                    realized += n * paise - cost;
                    held -= n;
                }
            } catch (TradeRejectedException rejected) {
                assertFalse(allowed);
            }
        }
        var p = reconcile(a);
        assertEquals(cash, p.cashBalance().movePointRight(2).longValueExact());
        assertEquals(realized, p.realizedPnl().movePointRight(2).longValueExact());
        assertEquals(basis, p.investedAmount().movePointRight(2).longValueExact());
        if (held > 0) trade(a, PaperTrade.Side.SELL, s, held);
        same("0", trading.portfolio(a).investedAmount());
        assertTrue(reconcile(a).holdings().isEmpty());
    }

    // HTTP contract, ownership and database protections

    @Test
    void newOrderTypesAreHiddenFromTheOriginalEndpointAndOwnersAreIsolated() {
        UUID a = account();
        UUID b = account();
        String s = quote("100");
        buy(a, s, 5);
        UUID id = UUID.randomUUID();
        var placed = call(a, HttpMethod.POST, "/orders", Map.of("id", id, "symbol", s, "type", "TRAILING_STOP",
                "quantity", 5, "trailPercent", 5));
        assertEquals(200, placed.status().value(), String.valueOf(placed.body()));
        assertEquals("PENDING", placed.body().path("status").asString());
        assertEquals(0, call(a, HttpMethod.GET, "/conditional-orders", null).body().size());
        assertEquals(1, call(a, HttpMethod.GET, "/orders?status=PENDING&symbol=" + s, null).body().path("totalElements").asInt());
        assertEquals(400, call(a, HttpMethod.GET, "/orders?status=NOPE", null).status().value());
        var completed = call(a, HttpMethod.GET, "/orders?status=COMPLETED", null).body();
        for (var item : completed.path("items")) {
            assertNotEquals("PENDING", item.path("status").asString());
        }
        int all = call(a, HttpMethod.GET, "/orders", null).body().path("totalElements").asInt();
        int waiting = call(a, HttpMethod.GET, "/orders?status=PENDING", null).body().path("totalElements").asInt();
        assertEquals(all - waiting, completed.path("totalElements").asInt());
        assertEquals(0, call(b, HttpMethod.GET, "/orders", null).body().path("totalElements").asInt());
        for (String path : List.of("/orders/" + id + "/cancel", "/orders/" + id + "/modify")) {
            assertEquals(404, call(b, HttpMethod.POST, path, Map.of("quantity", 1)).status().value());
            assertEquals(401, call(null, HttpMethod.POST, path, Map.of()).status().value());
        }
        assertEquals(404, call(b, HttpMethod.GET, "/orders/" + id, null).status().value());
        var refused = call(a, HttpMethod.POST, "/trades/sell", Map.of("symbol", s, "quantity", 1));
        assertEquals(409, refused.status().value());
        assertEquals("Insufficient shares", refused.body().path("message").asString());
        assertEquals("INSUFFICIENT_SHARES", refused.body().path("code").asString());
    }

    @Test
    void malformedOrdersAreRefusedWithoutSideEffects() {
        UUID a = account();
        String s = quote("100");
        List<Map<String, Object>> invalid = List.of(
                Map.of("type", "TRAILING_STOP", "trailAmount", 1, "trailPercent", 1),
                Map.of("type", "TRAILING_STOP"),
                Map.of("type", "TRAILING_STOP", "trailPercent", 60),
                Map.of("type", "LIMIT_BUY", "stopPrice", 90),
                Map.of("type", "LIMIT_BUY", "limitPrice", 90, "timeInForce", "GTD"),
                Map.of("type", "LIMIT_BUY", "limitPrice", 90, "timeInForce", "GTD", "expiresAt", "2020-01-01T00:00:00Z"),
                Map.of("type", "LIMIT_BUY", "limitPrice", new BigDecimal("1e-900000000")),
                Map.of("type", "LIMIT_BUY", "limitPrice", new BigDecimal("1e900000000")),
                Map.of("type", "MARKET_BUY", "limitPrice", 90));
        for (var fields : invalid) {
            var body = new java.util.HashMap<>(fields);
            body.putAll(Map.of("id", UUID.randomUUID(), "symbol", s, "quantity", 1));
            assertEquals(400, call(a, HttpMethod.POST, "/orders", body).status().value(), fields.toString());
        }
        assertEquals(0, orders.page(a, null, null, 0, 20).totalElements());
    }

    @Test
    void databaseRefusesImpossibleOrderAndLedgerRows() {
        UUID a = account();
        String s = quote("100");
        Order o = order(a, s, "LIMIT_BUY", 2, "90", null);
        for (String assignment : List.of("reserved_cash = 179", "reserved_quantity = 2", "status = 'FILLED'",
                "status = 'EXPIRED', completed_at = CURRENT_TIMESTAMP", "limit_price = 5", "order_type = 'TRAILING_STOP'",
                "time_in_force = 'DAY'", "high_water_price = 1")) {
            assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                    "UPDATE conditional_orders SET " + assignment + " WHERE id = ?", o.id()), assignment);
        }
        buy(a, s, 1);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE paper_trades SET realized_pnl = 1 WHERE trader_id = ?", a));
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
                "UPDATE paper_accounts SET cash_balance = -1 WHERE trader_id = ?", a));
    }

    // Estimates

    @Test
    void previewMatchesTheTradeThatFollows() {
        UUID a = account();
        String s = quote("100");
        buy(a, s, 3);
        price(s, "130.01");
        var p = call(a, HttpMethod.POST, "/orders/estimate/preview",
                Map.of("symbol", s, "type", "MARKET_BUY", "quantity", 4)).body();
        assertEquals(1, trades(a));
        // (300 + 520.04) / 7 = 117.148571...
        same("117.1486", p.path("averageCostAfter").decimalValue());
        same("117.15", p.path("breakEvenPrice").decimalValue());
        same("766", p.path("maxQuantity").decimalValue());
        var bought = buy(a, s, 4);
        assertEquals(0, bought.cashBalance().compareTo(p.path("cashAfter").decimalValue()));
        var after = trading.portfolio(a).holdings().get(0);
        same(p.path("averageCostAfter").decimalValue().toPlainString(), after.averagePrice());
        same(p.path("allocationAfterPercent").decimalValue().toPlainString(), after.allocationPercent());

        var sell = call(a, HttpMethod.POST, "/orders/estimate/preview",
                Map.of("symbol", s, "type", "MARKET_SELL", "quantity", 3)).body();
        var sold = trade(a, PaperTrade.Side.SELL, s, 3);
        same(sell.path("estimatedRealizedPnl").decimalValue().toPlainString(), sold.trade().realizedPnl());
        assertEquals(4, sell.path("quantityAfter").asInt());

        var shortfall = call(a, HttpMethod.POST, "/orders/estimate/preview",
                Map.of("symbol", s, "type", "LIMIT_BUY", "quantity", 1000, "limitPrice", "120")).body();
        assertFalse(shortfall.path("executable").asBoolean());
        assertEquals("INSUFFICIENT_CASH", shortfall.path("issues").get(0).path("code").asString());
        // Cash is 100000 - 300 - 520.04 + 390.03 = 99569.99
        same("20430.01", shortfall.path("cashShortfall").decimalValue());
        same("-7.70", shortfall.path("triggerDistancePercent").decimalValue());
        assertEquals("LIMIT_PRICE", shortfall.path("priceBasis").asString());
    }

    @Test
    void riskRewardIsPlainArithmetic() {
        UUID a = account();
        var r = call(a, HttpMethod.POST, "/orders/estimate/risk-reward",
                Map.of("quantity", 20, "entryPrice", 100, "stopPrice", 95, "targetPrice", 115)).body();
        same("100", r.path("totalRisk").decimalValue());
        same("300", r.path("totalReward").decimalValue());
        same("3", r.path("rewardToRiskRatio").decimalValue());
        same("25", r.path("breakEvenWinRatePercent").decimalValue());
        same("0.1", r.path("riskPercentOfEquity").decimalValue());
        assertEquals(400, call(a, HttpMethod.POST, "/orders/estimate/risk-reward",
                Map.of("quantity", 20, "entryPrice", 100, "stopPrice", 105, "targetPrice", 115)).status().value());
    }
}
