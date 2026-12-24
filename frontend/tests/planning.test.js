import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceTo, levelDomain, snapPrice, spreadLabels, toTick } from '../src/utils/priceLevels.js';
import { moveLevel, notHeld, planLevels, priceFields, slotsFor, startFrom, stepProblem, waitingFor } from '../src/utils/planner.js';
import { dayEnd } from '../src/utils/format.js';
import { axisLabels, contributions, deepestFall, equityPoints, layoutEquity, lengthOf, salesBySymbol } from '../src/utils/equity.js';
import { READINESS_MESSAGES, createReadinessService, retryDelay } from '../src/services/backendHealth.js';

test('the chart range includes near levels and leaves out far ones', () => {
    const [low, high] = levelDomain([95, 105], [{ price: 90 }, { price: 110 }, { price: 200 }], 100);
    assert.ok(low < 90 && high > 110 && high < 120);
    assert.deepEqual(levelDomain([95, 105], [{ price: 200 }], 100), [95, 105]);
});

test('dragged and starting prices are always prices the stock can have', () => {
    assert.equal(snapPrice(17850.1234, 900), '17850.00');
    assert.equal(snapPrice(100.03, 1), '100.05');
    assert.equal(snapPrice(100.03, 1, .01), '100.03');
    assert.equal(snapPrice(-5, 10), '0.05');
    assert.deepEqual(startFrom('LIMIT_BUY', 17850.35, 1), { limitPrice: '17671.85' });
    assert.deepEqual(moveLevel('stopPrice', {}, 100, 94.97), { stopPrice: '94.95' });
    assert.equal(toTick(100.05, .05, Math.floor), '100.05');
    // The same figures as the server's own rule.
    assert.equal(planLevels('TRAILING_STOP', { trailMode: 'percent', trailValue: '3' }, 17850.35)[0].price, 17314.8);
    assert.equal(planLevels('TRAILING_STOP', { trailMode: 'amount', trailValue: '2.05' }, 100)[0].price, 97.95);
});

test('a price between two steps is explained, except when an older order already has it', () => {
    const stock = { companyName: 'Harbour', tickSize: .05 };
    assert.match(stepProblem('LIMIT_BUY', { limitPrice: '100.03' }, stock), /₹0\.05.*₹100\.00 or ₹100\.05/);
    assert.equal(stepProblem('LIMIT_BUY', { limitPrice: '100.05' }, stock), '');
    assert.equal(stepProblem('LIMIT_BUY', { limitPrice: '100.03' }, { ...stock, tickSize: .01 }), '');
    assert.equal(stepProblem('LIMIT_BUY', { limitPrice: '100.03' }, stock, { limitPrice: 100.03 }), '');
    assert.ok(stepProblem('TRAILING_STOP', { trailMode: 'amount', trailValue: '2.03' }, stock));
    assert.equal(stepProblem('TRAILING_STOP', { trailMode: 'percent', trailValue: '2.03' }, stock), '');
});

test('an order for the day ends at the next 00:00 UTC in every time zone', () => {
    assert.equal(dayEnd(Date.parse('2026-12-24T23:59:59.999Z')), '2026-12-25T00:00:00.000Z');
    assert.equal(dayEnd(Date.parse('2026-12-25T00:00:00Z')), '2026-12-26T00:00:00.000Z');
});

test('labels never overlap and keep their order', () => {
    const placed = spreadLabels([50, 52, 51, 198], 20, 0, 200);
    const sorted = [...placed].sort((a, b) => a - b);
    sorted.slice(1).forEach((at, index) => assert.ok(at - sorted[index] >= 20));
    assert.ok(placed[0] < placed[2] && placed[2] < placed[1]);
    assert.ok(sorted.at(-1) <= 200);
});

test('distance works in both directions and reports a condition already met', () => {
    assert.deepEqual(distanceTo(100, 110, true), { amount: 10, percent: 10, met: false });
    assert.equal(distanceTo(100, 90, false).amount, -10);
    assert.equal(distanceTo(100, 100, true).met, true);
    assert.equal(distanceTo(100, 105, false).met, true);
});

test('each order type has only its own prices, and moving a marker changes only that price', () => {
    assert.deepEqual(priceFields('STOP_LIMIT'), ['stopPrice', 'limitPrice']);
    assert.deepEqual(planLevels('EXIT_PLAN', { takeProfitPrice: '110', stopPrice: '' }, 100).map(level => level.key), ['takeProfitPrice']);
    assert.deepEqual(moveLevel('stopPrice', {}, 100, 94.999), { stopPrice: '95.00' });
    assert.equal(slotsFor('EXIT_PLAN'), 2);
});

test('a trailing stop converts between its distance and its marker', () => {
    assert.equal(planLevels('TRAILING_STOP', { trailMode: 'percent', trailValue: '5' }, 200)[0].price, 190);
    assert.equal(planLevels('TRAILING_STOP', { trailMode: 'amount', trailValue: '5' }, 200)[0].price, 195);
    assert.deepEqual(moveLevel('trailValue', { trailMode: 'percent' }, 200, 180), { trailValue: '10.00' });
    assert.deepEqual(moveLevel('trailValue', { trailMode: 'percent' }, 200, 250), { trailValue: '0.10' });
});

test('starting prices sit on the correct side of the current price', () => {
    assert.deepEqual(startFrom('EXIT_PLAN', 100, 5), { takeProfitPrice: '105.00', stopPrice: '95.00' });
    const { stopPrice, limitPrice } = startFrom('STOP_LIMIT', 100, 5);
    assert.ok(Number(limitPrice) < Number(stopPrice));
});

test('a triggered stop-limit waits for its limit, and only old orders count as not held', () => {
    const order = { type: 'STOP_LIMIT', targetPrice: 90, limitPrice: 88, triggeredAt: null };
    assert.equal(waitingFor(order, 100).target, 90);
    assert.equal(waitingFor({ ...order, triggeredAt: '2026-01-01T00:00:00Z' }, 80).target, 88);
    assert.equal(notHeld({ reservedCash: 0, reservedQuantity: 0 }), true);
    assert.equal(notHeld({ exitPlanId: 'x', reservedCash: 0, reservedQuantity: 0 }), false);
});

const start = Date.UTC(2026, 0, 1);
const sample = (minutes, netWorth) => ({ capturedAt: new Date(start + minutes * 60000).toISOString(), netWorth });
const clusters = equityPoints([
    ...[0, 5, 10].map(minutes => sample(minutes, 100 - minutes)),
    ...[4000, 4005, 4010].map(minutes => sample(minutes, 95)),
], null);

test('long gaps are shortened and marked, and no balance is added', () => {
    const { runs, place, breaks } = layoutEquity(clusters, 600, 'time');
    assert.equal(runs.length, 2);
    assert.equal(runs.flat().length, 6);
    assert.equal(breaks.length, 1);
    assert.ok(breaks[0].right - breaks[0].left < 40);
    const across = clusters.map(place);
    across.slice(1).forEach((x, index) => assert.ok(x > across[index]));
    assert.ok(across[0] === 0 && Math.abs(across.at(-1) - 600) < 1e-6);
    const even = layoutEquity(clusters, 500, 'records');
    assert.deepEqual(clusters.map(even.place), [0, 100, 200, 300, 400, 500]);
});

test('one balance can be drawn, and axis labels keep their distance', () => {
    const one = equityPoints([sample(0, 100)], null);
    assert.ok(Number.isFinite(layoutEquity(one, 400, 'time').place(one[0])));
    const { place } = layoutEquity(clusters, 600, 'time');
    const labels = axisLabels(clusters, place, 600, String);
    labels.slice(1).forEach((label, index) => assert.ok(label.x - labels[index].x >= 84));
    assert.deepEqual([1, 37, 60, 90, 390, 1439, 1440, 1680, 2490, 3 * 1440].map(minutes => lengthOf(minutes * 60000)),
        ['1 minute', '37 minutes', '1 hour', '1 h 30 min', '6 h 30 min', '23 h 59 min', '1 day', '1 day 4 h', '1 day 17 h', '3 days']);
});

test('the deepest fall is measured from the earlier peak', () => {
    const points = equityPoints([100, 120, 90, 130, 125].map((value, index) => sample(index * 5, value)), null);
    const fall = deepestFall(points);
    assert.equal(fall.percent, 25);
    assert.equal(fall.trough.value, 90);
    assert.equal(deepestFall(equityPoints([sample(0, 1), sample(5, 2)], null)), null);
});

test('results by stock include shares already sold', () => {
    const sales = salesBySymbol([
        { symbol: 'AAPL', realizedPnl: 0.1, totalAmount: 100.1 }, { symbol: 'AAPL', realizedPnl: 0.2, totalAmount: 100.2 },
    ]);
    assert.deepEqual(sales.AAPL, { realized: 0.3, cost: 200, sales: 2 });
    const rows = contributions([{ symbol: 'TSLA', unrealizedPnl: -5, costBasis: 100 }], sales);
    assert.deepEqual(rows.map(row => [row.symbol, row.held, row.total]), [['TSLA', true, -5], ['AAPL', false, 0.3]]);
});

test('a request that keeps failing makes the status checks slow down instead of looping', async () => {
    let checks = 0;
    const timers = new Map();
    const service = createReadinessService({
        apiBase: '', now: () => 0, cancel: id => timers.delete(id),
        schedule: (run, delay) => { const id = Symbol('timer'); timers.set(id, { run, delay }); return id; },
        fetchImpl: async () => {
            checks += 1;
            return new Response(JSON.stringify({ application: 'TradeFlow', status: 'UP', mode: 'PAPER_TRADING', apiVersion: 'v1' }),
                { headers: { 'content-type': 'application/json' } });
        },
    });
    const settle = () => new Promise(resolve => { setTimeout(resolve, 5); });
    service.start();
    await settle();
    const delays = [];
    for (let round = 0; round < 3; round += 1) {
        service.notifyConnectivityFailure();
        service.notifyConnectivityFailure();
        assert.equal(service.getSnapshot().ready, true);
        assert.equal(timers.size, 1);
        const [[id, timer]] = timers;
        delays.push(timer.delay);
        timers.delete(id);
        timer.run();
        await settle();
    }
    assert.deepEqual(delays, [5000, 10000, 20000]);
    assert.equal(checks, 4);
    service.notifyConnectivityFailure();
    service.stop();
    assert.equal(timers.size, 0);
});

test('a failure long after the last check is checked at once', async () => {
    let time = 0;
    const service = createReadinessService({
        apiBase: '', now: () => time, schedule: () => 1, cancel: () => {},
        fetchImpl: async () => new Response(JSON.stringify({ application: 'TradeFlow', status: 'UP', mode: 'PAPER_TRADING', apiVersion: 'v1' }),
            { headers: { 'content-type': 'application/json' } }),
    });
    service.start();
    await new Promise(resolve => { setTimeout(resolve, 5); });
    time = 6000;
    service.notifyConnectivityFailure();
    assert.equal(service.getSnapshot().ready, false);
    service.stop();
});

test('waits between status checks grow, stay bounded and vary', () => {
    const middle = Array.from({ length: 8 }, (_, i) => retryDelay(i + 1, () => .5));
    assert.deepEqual(middle.slice(0, 3), [1000, 1600, 2560]);
    assert.equal(middle.at(-1), 8000);
    assert.equal(retryDelay(20, () => 0), 6000);
    assert.equal(retryDelay(20, () => 1), 10000);
});

test('a waking server, a missing database and a lost connection are told apart, and the check recovers', async () => {
    let time = 0;
    let online = true;
    let reply = () => new Response('<html>', { status: 502 });
    let next;
    const up = { application: 'TradeFlow', status: 'UP', mode: 'PAPER_TRADING', apiVersion: 'v1' };
    const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    const service = createReadinessService({
        apiBase: '', now: () => time, random: () => .5, online: () => online, cancel: () => {},
        schedule: (run, delay) => { if (delay <= 8000) next = { run, delay }; return 1; },
        fetchImpl: async () => reply(),
    });
    const settle = () => new Promise(resolve => { setTimeout(resolve, 5); });
    const step = async () => { time += next.delay; next.run(); await settle(); return service.getSnapshot(); };

    service.start();
    await settle();
    assert.equal(service.getSnapshot().message, READINESS_MESSAGES.waking);
    reply = () => json({ ...up, status: 'DOWN' }, 503);
    assert.equal((await step()).message, READINESS_MESSAGES.database);
    reply = () => new Response('', { status: 502 });
    time = 61_000;
    assert.equal((await step()).message, READINESS_MESSAGES.slow);
    time = 179_000;
    assert.equal((await step()).status, 'unavailable');

    online = false;
    service.resume();
    assert.equal(service.getSnapshot().message, READINESS_MESSAGES.offline);
    online = true;
    reply = () => json(up, 200);
    service.resume();
    await settle();
    assert.equal(service.getSnapshot().ready, true);
    assert.equal(service.getStats().maxConcurrent, 1);
    service.stop();
});
