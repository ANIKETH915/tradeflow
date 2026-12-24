import test from 'node:test';
import assert from 'node:assert/strict';
import { minimumSamples, validCapital } from '../src/utils/research.js';

test('capital accepts only bounded decimal values', () => {
    for (const value of ['1000', '100000.01', '10000000']) assert.equal(validCapital(value), true);
    for (const value of ['999', '10000001', '1e5', '-1000', '1000.001', '']) {
        assert.equal(validCapital(value), false);
    }
});

test('strategy warmup requires a following execution observation', () => {
    assert.equal(minimumSamples('SMA_CROSSOVER'), 22);
    assert.equal(minimumSamples('RSI'), 16);
    assert.equal(minimumSamples('BUY_HOLD'), 2);
});
