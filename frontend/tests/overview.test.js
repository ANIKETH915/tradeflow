import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    allocationOf, balanceSeries, greeting, segments, shareText, startingCapital, thin, ticks, valueDomain,
} from '../src/utils/overview.js';
import { connectionState, pages } from '../src/components/navigation.js';

const at = minutes => new Date(Date.UTC(2026, 0, 1) + minutes * 60000).toISOString();
const account = {
    netWorth: 100500.1, totalPnl: 500.1, availableCash: 60000, reservedCash: 10000,
    holdings: [{ symbol: 'AAPL', companyName: 'Apple', marketValue: 30500.1, quantity: 2, reservedQuantity: 1 }],
};

test('greets by the time of day', () => {
    assert.deepEqual([4, 5, 11, 12, 16, 17, 23].map(greeting), [
        'Good evening', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening']);
});

test('starting capital is the account value without its gains or losses', () => {
    assert.equal(startingCapital(account), 100000);
    assert.equal(startingCapital({ netWorth: 97631.15, totalPnl: -2368.85 }), 100000);
});

test('allocation adds up once and keeps held shares inside their holding', () => {
    const { total, slices } = allocationOf(account);
    assert.ok(Math.abs(total - account.netWorth) < .001);
    assert.deepEqual(slices.map(slice => slice.key), ['cash', 'reserved', 'AAPL']);
    assert.ok(Math.abs(slices.reduce((sum, slice) => sum + slice.percent, 0) - 100) < 1e-9);
    const cash = allocationOf({ availableCash: 100000, reservedCash: 0, holdings: [] });
    assert.deepEqual(cash.slices.map(slice => slice.percent), [100]);
    assert.equal(allocationOf({ availableCash: 0, reservedCash: 0, holdings: [] }).slices[0].percent, 0);
    assert.deepEqual([0, .04, 12.34, 99.97, 100].map(shareText), ['0.0%', '<0.1%', '12.3%', '>99.9%', '100.0%']);
});

test('the balance series is ordered, drops bad records and ends with the live value', () => {
    const history = [{ capturedAt: at(5), netWorth: 2 }, { capturedAt: at(0), netWorth: 1 }, { capturedAt: 'x', netWorth: 9 }];
    const live = { time: Date.parse(at(3)), value: 3 };
    assert.deepEqual(balanceSeries(history, live).map(point => point.value), [1, 2, 3]);
    assert.ok(balanceSeries(history, live)[2].time > Date.parse(at(5)));
    assert.equal(balanceSeries([], live).length, 1);
    const gaps = balanceSeries([0, 5, 60, 65].map((minute, value) => ({ capturedAt: at(minute), netWorth: value })));
    assert.deepEqual(segments(gaps).map(run => run.length), [2, 2]);
});

test('a thinned series keeps its real extremes and ends', () => {
    const points = Array.from({ length: 8000 }, (_, time) => ({ time, value: Math.sin(time / 90) }));
    points[4321].value = 9;
    points[777].value = -9;
    const kept = thin(points);
    assert.ok(kept.length <= 620);
    assert.ok(kept.every(point => points[point.time] === point));
    assert.ok(kept.includes(points[4321]) && kept.includes(points[777]) && kept.includes(points[0]) && kept.includes(points[7999]));
});

test('the chart scale stays valid for flat and distant balances', () => {
    const flat = valueDomain([{ value: 100000 }, { value: 100000 }], 100000);
    assert.ok(flat.min < 100000 && flat.max > 100000 && flat.showCapital);
    const roomy = valueDomain([{ value: 99000 }, { value: 100500 }], 100000, .2);
    assert.ok(Math.abs((99000 - roomy.min) / (roomy.max - roomy.min) - .2) < 1e-9);
    assert.equal(valueDomain([{ value: 150000 }, { value: 150100 }], 100000).showCapital, false);
    const values = ticks(flat.min, flat.max);
    assert.ok(values.length >= 2 && values.length <= 6 && values.every(value => value >= flat.min && value <= flat.max));
});

test('the connection label follows the real connection', () => {
    const label = (...state) => connectionState(...state)[1];
    assert.equal(label('ready', 'connected', true), 'Simulation connected');
    assert.equal(label('ready', 'connecting', false), 'Connecting');
    assert.equal(label('ready', 'polling', true), 'Reconnecting');
    assert.equal(label('waking', 'polling', true), 'Reconnecting');
    assert.equal(label('unavailable', 'polling', true), 'Unavailable');
    assert.equal(new Set(pages.map(([key]) => key)).size, 8);
});
