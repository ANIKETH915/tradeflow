import assert from 'node:assert/strict';
import { test } from 'node:test';
import { account, sampleHistory, summarize } from '../src/components/landing/samplePortfolio.js';
import { START_CASH, STOCKS, samplePrices } from '../src/components/landing/sampleMarket.js';
import { samplePlans } from '../src/components/landing/samplePlans.js';

test('the sample portfolio adds up', () => {
    const totals = summarize(account);
    assert.equal(totals.available + totals.reserved + totals.value, totals.total);
    assert.equal(START_CASH + totals.realized + totals.unrealized, totals.total);
    assert.ok(Math.abs(totals.allocation.reduce((sum, part) => sum + part.share, 0) - 100) < 1e-9);
    assert.equal(sampleHistory(totals.total).at(-1), totals.total);
});

test('sample prices respect the simulator’s half-percent step', () => {
    for (const { symbol } of STOCKS) {
        const prices = samplePrices(symbol);
        for (let i = 1; i < prices.length; i++) assert.ok(Math.abs(prices[i] / prices[i - 1] - 1) <= .0051, symbol);
    }
});

test('order illustrations trigger where they say they do', () => {
    const { alert, limit, exit, trail } = samplePlans;
    assert.ok(alert.hit > 0 && alert.prices[alert.hit] >= alert.target);
    assert.ok(limit.hit > 0 && limit.prices[limit.hit] <= limit.limit);
    assert.ok(exit.hit > 0 && exit.prices[exit.hit] >= exit.target);
    assert.ok(trail.hit < trail.prices.length && trail.prices[trail.hit] <= trail.stops.at(-1));
    assert.ok(trail.stops.every((stop, i) => i === 0 || stop >= trail.stops[i - 1]), 'the stop never moves down');
});
