import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAlertTarget, unreadAlertCount, watchlistApi } from '../src/services/watchlistApi.js';

test('validates positive decimal prices without floating-point conversion', () => {
    assert.equal(normalizeAlertTarget(' 18000.25 '), '18000.25');
    assert.equal(normalizeAlertTarget('0.01'), '0.01');
    assert.equal(normalizeAlertTarget('99999999999999999.99'), '99999999999999999.99');
    for (const invalid of ['', '0', '0.00', '-2', '1.234', '1e5', '100000000000000000']) {
        assert.equal(normalizeAlertTarget(invalid), null);
    }
});

test('counts only triggered and unacknowledged alerts', () => {
    assert.equal(unreadAlertCount([
        { triggeredAt: null, acknowledgedAt: null },
        { triggeredAt: '2026-01-01', acknowledgedAt: null },
        { triggeredAt: '2026-01-01', acknowledgedAt: '2026-01-02' },
    ]), 1);
});

test('watchlist mutations use authenticated REST requests and preserve target precision', async t => {
    const original = globalThis.fetch;
    const calls = [];
    t.after(() => { globalThis.fetch = original; });
    globalThis.fetch = async (path, options) => {
        calls.push({ path, options });
        if (options.method === 'GET') return Response.json({ items: [], alerts: [] });
        if (path.endsWith('/alerts')) return Response.json({ id: crypto.randomUUID() });
        return Response.json({ ok: true });
    };
    await watchlistApi.list('test-token');
    await watchlistApi.add('test-token', 'AAPL');
    await watchlistApi.remove('test-token', 'AAPL');
    await watchlistApi.createAlert('test-token', {
        symbol: 'AAPL', direction: 'ABOVE', targetPrice: '18000.25',
    });
    await watchlistApi.acknowledge('test-token', 'id');
    await watchlistApi.removeAlert('test-token', 'id');
    assert.deepEqual(calls.map(call => [call.options.method, call.path]), [
        ['GET', '/api/v1/watchlist'],
        ['POST', '/api/v1/watchlist/items/AAPL'],
        ['DELETE', '/api/v1/watchlist/items/AAPL'],
        ['POST', '/api/v1/watchlist/alerts'],
        ['POST', '/api/v1/watchlist/alerts/id/acknowledge'],
        ['DELETE', '/api/v1/watchlist/alerts/id'],
    ]);
    assert.ok(calls.every(call => call.options.headers.Authorization === 'Bearer test-token'));
    assert.equal(JSON.parse(calls[3].options.body).targetPrice, '18000.25');
});
