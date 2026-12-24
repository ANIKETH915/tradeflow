import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, REJECTION_MESSAGES } from '../src/services/api.js';
import {
    buildChange, buildOrder, buildPreviews, conditionalOrdersApi, emptyOrderForm, isUncertain,
    newOrderId, orderToForm, rejectionText,
} from '../src/services/conditionalOrdersApi.js';
import { getPerformance } from '../src/services/portfolioAnalyticsApi.js';

const id = 'caa5fab3-26b3-4a38-8f01-23d4568c98d2';
const now = Date.parse('2026-12-23T10:00:00Z');
const form = patch => ({ ...emptyOrderForm, ...patch });
const order = patch => ({
    id, symbol: 'AAPL', type: 'LIMIT_BUY', quantity: 2, targetPrice: 100, status: 'PENDING',
    createdAt: '2026-12-23T10:00:00Z', completedAt: null, tradeId: null, executionPrice: null,
    rejectionReason: null, limitPrice: 100, stopPrice: null, trailAmount: null, trailPercent: null,
    highWaterPrice: null, triggeredAt: null, timeInForce: 'GTC', expiresAt: null, exitPlanId: null,
    reservedCash: 200, reservedQuantity: 0, ...patch,
});

function reply(t, body, status = 200) {
    const original = globalThis.fetch;
    const calls = [];
    t.after(() => { globalThis.fetch = original; });
    globalThis.fetch = async (path, options) => {
        calls.push({ path, body: options.body && JSON.parse(options.body) });
        return Response.json(body, { status });
    };
    return calls;
}

test('each order type sends only its own prices, with decimals preserved', () => {
    const all = form({
        quantity: '2', limitPrice: '99.50', stopPrice: '100.25', takeProfitPrice: '120.00', trailValue: '5.5',
    });
    const shared = { id, symbol: 'AAPL', quantity: 2, timeInForce: 'GTC' };
    const expected = {
        LIMIT_BUY: { limitPrice: '99.50' },
        LIMIT_SELL: { limitPrice: '99.50' },
        STOP_LOSS: { stopPrice: '100.25' },
        STOP_LIMIT: { stopPrice: '100.25', limitPrice: '99.50' },
        TRAILING_STOP: { trailPercent: '5.5' },
    };
    for (const [type, prices] of Object.entries(expected)) {
        assert.deepEqual(buildOrder(id, 'AAPL', type, all).body, { ...shared, ...prices, type });
    }
    assert.deepEqual(buildOrder(id, 'AAPL', 'EXIT_PLAN', all).body, {
        ...shared, takeProfitPrice: '120.00', stopPrice: '100.25',
    });
    assert.deepEqual(buildPreviews('AAPL', 'EXIT_PLAN', all).map(body => body.type),
        ['LIMIT_SELL', 'STOP_LOSS']);
});

test('invalid quantities, prices and order types are rejected', () => {
    for (const quantity of ['0', '1.5', '1000001', '-1']) {
        assert.ok(buildOrder(id, 'AAPL', 'STOP_LOSS', form({ quantity, stopPrice: '100' })).error);
    }
    for (const limitPrice of ['', '0.00', '-1', '1.001', '1e2', '100000000000000000']) {
        assert.ok(buildOrder(id, 'AAPL', 'LIMIT_SELL', form({ limitPrice })).error);
        assert.deepEqual(buildPreviews('AAPL', 'LIMIT_SELL', form({ limitPrice })), []);
    }
    for (const trailValue of ['0.09', '50.01', '']) {
        assert.ok(buildOrder(id, 'AAPL', 'TRAILING_STOP', form({ trailValue })).error);
    }
    assert.ok(buildOrder(id, 'AAPL', 'STOP_LIMIT', form({ stopPrice: '100', limitPrice: '100.01' })).error);
    assert.ok(buildOrder(id, 'AAPL', 'EXIT_PLAN', form({ stopPrice: '100', takeProfitPrice: '100' })).error);
    assert.ok(buildOrder(id, 'AAPL', 'MARKET', form({ limitPrice: '100' })).error);
});

test('a dated expiry must be in the future and within 90 days', () => {
    const at = expiresAt => buildOrder(id, 'AAPL', 'LIMIT_BUY',
        form({ limitPrice: '1', timeInForce: 'GTD', expiresAt }), now);
    assert.equal(at('2026-12-24T10:00:00Z').body.expiresAt, '2026-12-24T10:00:00.000Z');
    for (const bad of ['', '2026-12-23T10:00:00Z', '2027-04-01T10:00:00Z']) assert.ok(at(bad).error);
});

test('an edit sends only what changed', () => {
    const current = order();
    const same = orderToForm(current);
    assert.ok(buildChange(current, same).error);
    assert.deepEqual(buildChange(current, { ...same, limitPrice: '100.00', quantity: '3' }).change,
        { quantity: 3 });
    assert.deepEqual(buildChange(current, { ...same, timeInForce: 'DAY' }).change, { timeInForce: 'DAY' });
    const trailing = order({ type: 'TRAILING_STOP', limitPrice: null, trailPercent: 5 });
    assert.deepEqual(buildChange(trailing,
        { ...orderToForm(trailing), trailMode: 'amount', trailValue: '12' }).change, { trailAmount: '12' });
});

test('order replies must match the request and carry complete terms', async t => {
    const draft = buildOrder(id, 'AAPL', 'LIMIT_BUY', form({ limitPrice: '100' }));
    const calls = reply(t, order());
    assert.equal((await conditionalOrdersApi.create('example', draft)).reservedCash, 200);
    assert.equal(calls[0].path, '/api/v1/orders');
    for (const patch of [{ symbol: 'MSFT' }, { id: newOrderId() }, { reservedCash: undefined },
        { status: 'UNKNOWN' }, { timeInForce: null }]) {
        reply(t, order(patch));
        await assert.rejects(conditionalOrdersApi.create('example', draft), ApiError);
    }
    reply(t, order({ type: 'TRAILING_STOP' }));
    await assert.rejects(conditionalOrdersApi.cancel('example', id), ApiError);
    reply(t, order({ id: newOrderId() }));
    await assert.rejects(conditionalOrdersApi.modify('example', id, { quantity: 3 }), ApiError);
});

test('an exit plan reply must hold both linked legs', async t => {
    const draft = buildOrder(id, 'AAPL', 'EXIT_PLAN', form({ stopPrice: '90', takeProfitPrice: '110' }));
    const leg = patch => order({
        id: newOrderId(), exitPlanId: id, limitPrice: null, reservedCash: 0, reservedQuantity: 1, ...patch,
    });
    const plan = {
        id,
        takeProfit: leg({ type: 'LIMIT_SELL', limitPrice: 110 }),
        stopLoss: leg({ type: 'STOP_LOSS', stopPrice: 90 }),
    };
    const calls = reply(t, plan);
    assert.equal((await conditionalOrdersApi.create('example', draft)).id, id);
    assert.equal(calls[0].path, '/api/v1/orders/exit-plans');
    reply(t, { ...plan, stopLoss: { ...plan.stopLoss, exitPlanId: null } });
    await assert.rejects(conditionalOrdersApi.create('example', draft), ApiError);
});

test('every backend rejection code has a safe message and hides server text', async t => {
    for (const [code, message] of Object.entries(REJECTION_MESSAGES)) {
        reply(t, { message: 'raw server text', code, detail: 'internal numbers' }, 409);
        await assert.rejects(conditionalOrdersApi.cancel('example', id),
            error => error.code === code && error.message === message);
    }
    for (const code of ['SOMETHING_NEW', 'constructor', null]) {
        reply(t, { message: 'raw server text', code }, 409);
        await assert.rejects(conditionalOrdersApi.cancel('example', id),
            error => error.code === null && !error.message.includes('raw'));
    }
    assert.equal(rejectionText({ rejectionReason: 'Insufficient shares' }), REJECTION_MESSAGES.INSUFFICIENT_SHARES);
    assert.doesNotMatch(rejectionText({ rejectionReason: 'raw server text' }), /raw/);
});

test('an unverified order is looked up by ID, and a missing one is not an error', async t => {
    reply(t, { message: 'Order not found' }, 404);
    const draft = buildOrder(id, 'AAPL', 'LIMIT_BUY', form({ limitPrice: '100' }));
    assert.deepEqual(await conditionalOrdersApi.find('example', draft), []);
});

test('performance accepts missing measures as null but not as absent', async t => {
    const performance = {
        asOf: '2026-12-23T10:00:00Z', range: '7D', day: null, maxDrawdownPercent: null,
        bestHolding: null, worstHolding: null, currency: 'INR',
        closedPositions: {
            total: 0, wins: 0, losses: 0, breakeven: 0, winRate: null, averageProfit: null,
            averageLoss: null, totalProfit: 0, totalLoss: 0, profitFactor: null,
        },
        diversification: {
            holdings: 0, largestHoldingPercent: null, effectiveHoldings: null, cashPercent: 100,
        },
    };
    reply(t, performance);
    assert.equal((await getPerformance('example', '7D')).day, null);
    reply(t, { ...performance, closedPositions: {} });
    await assert.rejects(getPerformance('example', '7D'), ApiError);
});

test('only ambiguous outcomes require same-ID recovery', () => {
    for (const status of [0, 200, 408, 500, 503]) assert.equal(isUncertain({ status }), true);
    for (const status of [400, 401, 403, 409]) assert.equal(isUncertain({ status }), false);
    assert.notEqual(newOrderId(), newOrderId());
});
