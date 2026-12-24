import test from 'node:test';
import assert from 'node:assert/strict';
import { lineSegments, priceDomain } from '../src/utils/terminalChart.js';

const bars = [0, 1, 3].map((minute, index) => ({
    start: new Date(minute * 60000).toISOString(),
    close: 100 + index,
    low: 99 + index,
    high: 101 + index,
    sma20: index === 0 ? null : 100,
}));

test('domain includes enabled averages and ignores missing values', () => {
    const [low, high] = priceDomain([{ ...bars[0], sma20: 80 }], ['sma20']);
    assert.ok(low < 80);
    assert.ok(high > 101);
    assert.deepEqual(priceDomain([]), [0, 1]);
});

test('a recorded line opens at each pause and wherever a value is missing', () => {
    const x = (bar) => Date.parse(bar.start);
    const closes = lineSegments(bars, 'close', new Set([bars[2].start]), x, (v) => v);
    assert.deepEqual(closes, [[[0, 100], [60000, 101]], [[180000, 102]]]);
    // Indicators are calculated candle by candle, so a pause does not split them. A missing value does.
    assert.deepEqual(lineSegments(bars, 'sma20', new Set(), x, (v) => v), [[[60000, 100], [180000, 100]]]);
    const holed = [bars[1], { ...bars[1], sma20: null }, bars[2]];
    assert.equal(lineSegments(holed, 'sma20', new Set(), x, (v) => v).length, 2);
});
