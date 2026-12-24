import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    averageOf, candlesOf, candlesUntil, eventsOf, frameOf, holdingsOf, indicatorsOf, pausesOf, progressOf, readPrices, riskBand, sameWindow, strengthOf, testedPrices, tradesUntil,
} from '../src/utils/replay.js';
import { validResponse } from '../src/services/responses.js';

const start = Date.UTC(2026, 0, 1);
const iso = index => new Date(start + index * 300000).toISOString();
const pricesOf = values => values.map((price, index) => ({ time: start + index * 300000, price }));
const complete = (values, fills, capital = 1000) => {
    let cash = capital;
    let shares = 0;
    const equity = values.map((price, index) => {
        const fill = fills.find(item => item.at === index);
        if (fill) {
            cash += (fill.side === 'BUY' ? -1 : 1) * fill.quantity * price;
            shares = fill.side === 'BUY' ? fill.quantity : 0;
        }
        return { time: iso(index), value: cash + shares * price };
    });
    return { status: 'COMPLETE', startingCapital: capital, equity, fills: fills.map(({ at, side, quantity }) => ({ time: iso(at), side, quantity, price: values[at] })) };
};

test('indicators match the backtest rules and stay empty until there is enough history', () => {
    const prices = pricesOf([1, 2, 3, 4, 5, 6]);
    assert.deepEqual(averageOf(prices, 5), [null, null, null, null, 3, 4]);
    assert.equal(strengthOf(pricesOf(Array(20).fill(100)))[14], 50);
    assert.equal(strengthOf(pricesOf(Array.from({ length: 20 }, (_, i) => 100 + i)))[13], null);
    assert.equal(strengthOf(pricesOf(Array.from({ length: 20 }, (_, i) => 100 + i)))[14], 100);
    assert.equal(strengthOf(pricesOf(Array.from({ length: 20 }, (_, i) => 100 - i)))[19], 0);
});

test('a crossover signal comes one recorded price before its fill', () => {
    const values = [...Array(20).fill(100), 99, 98, 99, 104, 110, 112, 112, 108, 96, 88, 84, 84];
    const prices = pricesOf(values);
    const indicators = indicatorsOf(prices);
    const up = values.findIndex((_, index) => indicators.slow[index] !== null && indicators.fast[index] > indicators.slow[index]);
    const down = values.findIndex((_, index) => index > up && indicators.fast[index] < indicators.slow[index]);
    const result = complete(values, [{ at: up + 1, side: 'BUY', quantity: 8 }, { at: down + 1, side: 'SELL', quantity: 8 }]);
    const events = eventsOf('SMA_CROSSOVER', prices, indicators, result);
    assert.deepEqual(events.map(event => [event.kind, event.side, event.index]), [
        ['signal', 'BUY', up], ['fill', 'BUY', up + 1], ['signal', 'SELL', down], ['fill', 'SELL', down + 1],
    ]);
    assert.deepEqual(holdingsOf(events, values.length).map(({ from, to, open }) => [from, to, open]), [[up + 1, down + 1, false]]);
    assert.deepEqual(tradesUntil(events, up), { orders: 0, buys: 0, sells: 0, wins: 0, holding: 0 });
    assert.equal(tradesUntil(events, up + 1).holding, 8);
    assert.equal(tradesUntil(events, values.length).sells, 1);
});

test('a signal that could not fill says why', () => {
    const prices = pricesOf([500, 501, 502]);
    const poor = eventsOf('BUY_HOLD', prices, indicatorsOf(prices), complete([500, 501, 502], [], 100));
    assert.deepEqual(poor.map(event => event.reason), ['cash']);
    const falling = Array.from({ length: 16 }, (_, index) => 100 - index);
    const late = eventsOf('RSI', pricesOf(falling), indicatorsOf(pricesOf(falling)), complete(falling, [{ at: 15, side: 'BUY', quantity: 1 }]));
    assert.deepEqual(late.map(event => event.kind), ['signal', 'fill']);
    const dip = eventsOf('RSI', pricesOf(falling), indicatorsOf(pricesOf(falling)), complete(falling, [], 10));
    assert.equal(dip.length, 1);
    assert.deepEqual(eventsOf('RSI', prices, indicatorsOf(prices), { status: 'INSUFFICIENT_DATA', equity: [], fills: [] }), []);
});

test('progress carries the value and deepest fall known at each moment', () => {
    const prices = pricesOf([100, 100, 120, 90, 130]);
    const progress = progressOf(complete([100, 100, 120, 90, 130], [{ at: 1, side: 'BUY', quantity: 10 }]), prices);
    assert.deepEqual(progress.map(point => point.value), [1000, 1000, 1200, 900, 1300]);
    assert.deepEqual(progress.map(point => point.fall), [0, 0, 0, 25, 25]);
});

test('candles come from recorded prices and never show what is still ahead', () => {
    const prices = pricesOf([10, 14, 8, 20, 21]);
    const candles = candlesOf(prices, 900);
    assert.deepEqual(candles.map(({ first, last, open, high, low, close }) => [first, last, open, high, low, close]), [[0, 2, 10, 14, 8, 8], [3, 4, 8, 21, 8, 21]]);
    const paused = [{ time: 0, price: 10 }, { time: 3600000, price: 20 }];
    assert.deepEqual(candlesOf(paused, 900).map(candle => candle.open), [10, 20]);
    const [seen] = candlesUntil(candles, prices, 1);
    assert.deepEqual([seen.low, seen.close, seen.forming], [10, 14, true]);
    assert.equal(candlesUntil(candles, prices, 1).length, 1);
    assert.equal(candles[0].close, 8);
});

test('tests are compared only over the same recorded prices', () => {
    const a = complete([1, 2, 3], []);
    const shifted = { ...a, equity: a.equity.slice(1) };
    assert.equal(sameWindow([a, a, { status: 'INSUFFICIENT_DATA', equity: [] }]), true);
    assert.equal(sameWindow([a, shifted]), false);
    assert.equal(testedPrices(readPrices([0, 1, 2, 3].map(index => ({ recordedAt: iso(index), price: 1 }))), [a]).length, 3);
    assert.equal(pausesOf([{ time: 0 }, { time: 300000 }, { time: 9000000 }]).length, 1);
});

test('the close-up follows the replay inside the period', () => {
    assert.deepEqual(frameOf(300, 299, false), [0, 299]);
    const [from, to] = frameOf(700, 0, true);
    assert.equal(from, 0);
    assert.equal(frameOf(700, 699, true)[1], 699);
    assert.ok(to < 699);
    assert.deepEqual(frameOf(20, 5, true), [0, 19]);
});

test('risk keeps its bands, and a missing score is not low risk', () => {
    assert.equal(riskBand(null), null);
    assert.deepEqual([34.9, 35, 65].map(score => riskBand(score).key), ['low', 'mid', 'high']);
});

test('recorded prices are checked when no candle interval is requested', () => {
    const body = { symbol: 'AAPL', currency: 'INR', marketDataMode: 'SIMULATED', points: [{ recordedAt: iso(0), price: 10 }] };
    assert.equal(validResponse('/market/stocks/AAPL/history?range=1D', 'GET', body), true);
    assert.equal(validResponse('/market/stocks/AAPL/history?range=1D', 'GET', { ...body, points: [{ recordedAt: 'x', price: 10 }] }), false);
    assert.equal(validResponse('/market/stocks/AAPL/history?range=1D&interval=5M', 'GET', body), false);
});
