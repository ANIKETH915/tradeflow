import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError } from '../src/services/api.js';
import { matchesReceipt, validIntent } from '../src/services/responses.js';
import { orderFigures, repriceOrder } from '../src/utils/orderReview.js';

const key = 'a4c08c48-6ef7-4e4c-b1d8-206fd5607934';
const review = { side: 'buy', symbol: 'AAPL', quantity: 3, price: 100.1, quotedAt: '2026-01-01T00:00:00Z' };
const quote = (price, updatedAt = '2026-01-01T00:05:00Z') => ({ symbol: 'AAPL', price, updatedAt });

test('order figures are exact at the paisa boundary', () => {
    assert.deepEqual(orderFigures(review, 100.1, 300.3, 0), { value: 30030n, covered: true, remaining: 0n });
    assert.equal(orderFigures(review, 100.1, 300.29, 0).covered, false);
    assert.deepEqual(orderFigures({ side: 'sell', quantity: 3 }, 0.07, 1, 3),
        { value: 21n, covered: true, remaining: 121n });
    assert.equal(orderFigures({ side: 'sell', quantity: 3 }, 0.07, 1, 2).covered, false);
    assert.equal(orderFigures(review, null, 1, 1), null);
});

test('repricing reports rises and falls and rechecks cash and shares', () => {
    assert.deepEqual(repriceOrder(review, quote(100.35), 1000, 0),
        { value: 30105n, covered: true, remaining: 69895n, difference: 75n });
    assert.equal(repriceOrder(review, quote(99.9), 1000, 0).difference, -60n);
    assert.equal(repriceOrder(review, quote(100.35), 300.5, 0).covered, false);
    assert.equal(repriceOrder({ ...review, side: 'sell' }, quote(99), 0, 2).covered, false);
});

test('the reviewed quote is never presented as the latest one', () => {
    assert.equal(repriceOrder(review, quote(100.1, review.quotedAt), 1000, 0), null);
    assert.equal(repriceOrder(review, quote(100.1), 1000, 0).difference, 0n);
});

test('market order sends the exact reviewed price and rejects a fill at another price', async t => {
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    for (const unitPrice of [19123.4, 19123.41]) {
        let raw;
        globalThis.fetch = async (_, options) => {
            raw = options.body;
            return Response.json({
                cashBalance: 1, currency: 'INR',
                trade: {
                    id: key, side: 'SELL', symbol: 'AAPL', quantity: 1, unitPrice, totalAmount: unitPrice,
                    realizedPnl: 0, executedAt: new Date().toISOString(),
                },
            }, { status: 201 });
        };
        const sent = api.trade('t', 'sell', { symbol: 'AAPL', quantity: 1, expectedPrice: 19123.4 }, key);
        if (unitPrice === 19123.4) await sent;
        else await assert.rejects(sent, ApiError);
        assert.equal(raw, '{"symbol":"AAPL","quantity":1,"expectedPrice":19123.4}');
    }
});

test('a changed price is a settled refusal, sent once', async t => {
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    let calls = 0;
    globalThis.fetch = async () => {
        calls++;
        return Response.json({ message: 'x', code: 'QUOTE_CHANGED', detail: 'secret' }, { status: 409 });
    };
    await assert.rejects(api.trade('t', 'buy', { symbol: 'AAPL', quantity: 1, expectedPrice: 1 }, key), error =>
        error.code === 'QUOTE_CHANGED' && error.status === 409
        && error.message === 'The price has changed since your review. Please review the updated amount before confirming.');
    assert.equal(calls, 1);
});

test('saved orders keep their reviewed price, and older saved orders stay readable', () => {
    const intent = { key, side: 'buy', symbol: 'AAPL', quantity: 1 };
    assert.equal(validIntent(intent), true);
    assert.equal(validIntent({ ...intent, expectedPrice: 100.1 }), true);
    for (const expectedPrice of [0, -1, '100', null]) {
        assert.equal(validIntent({ ...intent, expectedPrice }), false);
    }
    assert.equal(matchesReceipt({}, intent), false);
});
