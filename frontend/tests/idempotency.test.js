import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError, request } from '../src/services/api.js';

const key = 'a4c08c48-6ef7-4e4c-b1d8-206fd5607934';

test('market request preserves supplied idempotency key and request body', async () => {
    const original = globalThis.fetch;
    try {
        globalThis.fetch = async (path, options) => {
            assert.equal(path, '/api/v1/trades/buy');
            assert.equal(options.headers['Idempotency-Key'], key);
            assert.deepEqual(JSON.parse(options.body), { symbol: 'AAPL', quantity: 1 });
            return Response.json({
                cashBalance: 90000,
                currency: 'INR',
                trade: {
                    id: crypto.randomUUID(),
                    side: 'BUY',
                    symbol: 'AAPL',
                    quantity: 1,
                    unitPrice: 100,
                    totalAmount: 100,
                    realizedPnl: 0,
                    executedAt: new Date().toISOString(),
                },
            }, { status: 201 });
        };
        await api.trade('example', 'buy', { symbol: 'AAPL', quantity: 1 }, key);
    } finally {
        globalThis.fetch = original;
    }
});

test('rate limited trade reports 429 without retrying', async () => {
    const original = globalThis.fetch;
    let calls = 0;
    try {
        globalThis.fetch = async () => {
            calls++;
            return new Response(JSON.stringify({ message: 'Too many requests' }), { status: 429 });
        };
        await assert.rejects(api.trade('example', 'buy', { symbol: 'AAPL', quantity: 1 }, key),
            error => error instanceof ApiError && error.status === 429);
        assert.equal(calls, 1);
    } finally {
        globalThis.fetch = original;
    }
});

test('ambiguous replies never trigger a second submission', async t => {
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    for (const [status, raw] of [[201, '{}'], [201, ''], [201, '{'], [408, '{}']]) {
        let attempts = 0;
        globalThis.fetch = async (_, options) => {
            attempts++;
            assert.equal(options.headers['Idempotency-Key'], key);
            return new Response(raw, { status });
        };
        await assert.rejects(api.trade('example', 'buy', { symbol: 'AAPL', quantity: 1 }, key),
            error => error.status === status);
        assert.equal(attempts, 1);
    }
});

test('receipt must match the requested trade', async t => {
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    const intent = { side: 'buy', key, symbol: 'AAPL', quantity: 1 };
    globalThis.fetch = async () => Response.json({
        trade: {
            id: crypto.randomUUID(), symbol: 'MSFT', side: 'BUY', quantity: 1,
            unitPrice: 50, totalAmount: 50, realizedPnl: 0, executedAt: new Date().toISOString(),
        },
        cashBalance: 1000,
        currency: 'INR',
    });
    await assert.rejects(api.receipt('example', intent), ApiError);
});

test('read deadlines and caller cancellation have distinct outcomes', async t => {
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    globalThis.fetch = (_, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    await assert.rejects(request('/portfolio', { timeout: 10 }), error => error.status === 408);
    const controller = new AbortController();
    const pending = api.portfolio('example', controller.signal);
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
});

test('reject invalid nested portfolio and malformed page data before rendering', async t => {
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    const portfolio = {
        cashBalance: 100, investedAmount: 0, holdingsValue: 0, netWorth: 100,
        totalPnl: 0, realizedPnl: 0, unrealizedPnl: 0, currency: 'INR', holdings: [],
        availableCash: 100, reservedCash: 0,
    };
    globalThis.fetch = async () => Response.json(portfolio);
    assert.equal((await api.portfolio('example')).availableCash, 100);
    for (const patch of [{ holdings: null }, { holdings: [{}] }, { cashBalance: '100' },
        { availableCash: undefined }, { reservedCash: -1 }]) {
        globalThis.fetch = async () => Response.json({ ...portfolio, ...patch });
        await assert.rejects(api.portfolio('example'), ApiError);
    }
    globalThis.fetch = async () => Response.json({});
    for (const route of ['/market/stocks', '/auth/login', '/orders',
        '/portfolio/analytics', '/portfolio/performance', '/research/backtest', '/research/risk']) {
        await assert.rejects(request(route), ApiError);
    }
});
