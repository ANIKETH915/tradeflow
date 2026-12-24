import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    validateQuantity,
    inr,
    signedMoney,
    pct,
    parsePaise,
    multiplyPaise,
    paiseToNumber,
} from '../src/utils/format.js';
import { api, ApiError, request, resolveApiBase } from '../src/services/api.js';

test('quantity rules match Java DTO bounds', () => {
    for (const value of ['1', '1000000', 5]) assert.equal(validateQuantity(value), true);
    for (const value of ['0', '-1', '1.5', '1e2', '1000001', '', NaN])
        assert.equal(validateQuantity(value), false);
});
test('formatters preserve zero and distinguish unavailable values', () => {
    assert.match(inr(0), /0\.00/);
    assert.equal(inr(null), '—');
    assert.equal(signedMoney(undefined), '—');
    assert.equal(pct(-1.2), '-1.20%');
    assert.equal(pct(0.45), '+0.45%');
});
test('trade sends only symbol and quantity and uses bearer token', async () => {
    const original = globalThis.fetch;
    try {
        globalThis.fetch = async (path, options) => {
            assert.equal(path, '/api/v1/trades/buy');
            assert.equal(options.method, 'POST');
            assert.equal(options.headers.Authorization, 'Bearer example');
            assert.equal(options.credentials, 'omit');
            assert.deepEqual(JSON.parse(options.body), { symbol: 'AAPL', quantity: 2 });
            return Response.json({
                cashBalance: 90000,
                currency: 'INR',
                trade: {
                    id: crypto.randomUUID(),
                    side: 'BUY',
                    symbol: 'AAPL',
                    quantity: 2,
                    unitPrice: 100,
                    totalAmount: 200,
                    realizedPnl: 0,
                    executedAt: new Date().toISOString(),
                },
            }, { status: 201 });
        };
        assert.equal(
            (await api.trade('example', 'buy', { symbol: 'AAPL', quantity: 2 })).trade.side,
            'BUY'
        );
    } finally {
        globalThis.fetch = original;
    }
});
test('failed order is never automatically retried', async () => {
    const original = globalThis.fetch;
    let calls = 0;
    try {
        globalThis.fetch = async () => {
            calls++;
            throw new TypeError('network failure');
        };
        await assert.rejects(
            api.trade('example', 'sell', { symbol: 'AAPL', quantity: 1 }),
            e => e instanceof ApiError && e.status === 0
        );
        assert.equal(calls, 1);
    } finally {
        globalThis.fetch = original;
    }
});
test('server rejection retains HTTP status and message', async () => {
    const original = globalThis.fetch;
    try {
        globalThis.fetch = async () =>
            new Response(JSON.stringify({ message: 'Insufficient virtual cash' }), { status: 409 });
        await assert.rejects(
            api.trade('example', 'buy', { symbol: 'AAPL', quantity: 2 }),
            e => e.status === 409 && e.message === 'Insufficient virtual cash'
        );
    } finally {
        globalThis.fetch = original;
    }
});
test('paise helpers perform exact minor-unit multiplication without float drift', () => {
    assert.equal(parsePaise('19.99'), 1999n);
    assert.equal(parsePaise(100000), 10000000n);
    assert.equal(multiplyPaise('19.99', 3), 5997n);
    assert.equal(paiseToNumber(5997n), 59.97);
    assert.equal(multiplyPaise('33333.34', 3) > parsePaise(100000), true);
    assert.equal(multiplyPaise('33333.33', 3) <= parsePaise(100000), true);
    assert.equal(multiplyPaise('-5', 1), null);
});
test('csvMeta preserves X-TradeFlow-Truncated status header', async () => {
    const original = globalThis.fetch;
    try {
        globalThis.fetch = async () =>
            new Response('id,symbol\n1,RELIANCE\n', {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'X-TradeFlow-Truncated': 'true',
                },
            });
        const file = await request('/portfolio/analytics/export?report=trades&range=7D', {
            token: 'example',
            csvMeta: true,
        });
        assert.equal(file.truncated, true);
        assert.match(await file.blob.text(), /RELIANCE/);
    } finally {
        globalThis.fetch = original;
    }
});
test('resolveApiBase allows HTTPS or loopback origins and rejects insecure remote URLs', () => {
    assert.equal(resolveApiBase(''), '/api/v1');
    assert.equal(resolveApiBase('https://api.example.com/'), 'https://api.example.com/api/v1');
    assert.equal(resolveApiBase('http://localhost:8080/'), 'http://localhost:8080/api/v1');
    assert.equal(resolveApiBase('http://example.com'), '/api/v1');
    assert.equal(resolveApiBase('javascript:alert(1)'), '/api/v1');
});
