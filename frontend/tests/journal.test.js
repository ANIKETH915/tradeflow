import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityOf, bySymbol, costOf, dayOf, filterTrades, isNarrowed, journalCsv, NO_FILTERS, outcomeOf, pageLinks, shiftDay, shiftMonth, summarize, weeksOf } from '../src/utils/journal.js';

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const trade = (id, side, symbol, total, realizedPnl, executedAt, quantity = 1) => ({ id, side, symbol, quantity, unitPrice: total / quantity, totalAmount: total, realizedPnl, executedAt });
const trades = [
    trade('d4', 'SELL', 'TSLA', 200, 0, at(23, 0, 5)), trade('c3', 'SELL', 'AAPL', 90.1, -9.9, at(22, 23, 55)),
    trade('b2', 'SELL', 'AAPL', 110.3, 10.2, at(22, 9)), trade('a1', 'BUY', 'AAPL', 300, 0, at(20, 9), 3),
];
const names = { AAPL: 'Apple', TSLA: 'Tesla' };
const find = change => filterTrades(trades, { ...NO_FILTERS, ...change }, symbol => names[symbol]).map(item => item.id);

test('months have the right length and first weekday', () => {
    assert.deepEqual(weeksOf('2026-12')[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    assert.equal(weeksOf('2028-02').flat().filter(Boolean).length, 29);
    assert.equal(weeksOf('2026-02').length, 4);
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
    assert.equal(shiftMonth('2026-01', -1), '2025-12');
    assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
});

test('trades just before and after midnight belong to their own days', () => {
    const activity = activityOf(trades);
    assert.equal(dayOf(trades[0].executedAt), '2026-12-23');
    assert.deepEqual([activity.get('2026-12-22').sells, activity.get('2026-12-23').even], [2, 1]);
    assert.equal(activity.has('2026-12-21'), false);
});

test('realized results come from recorded sales, not from sales minus purchases', () => {
    const total = summarize(trades);
    assert.deepEqual([total.orders, total.buys, total.sells, total.bought, total.sold, total.realized], [4, 1, 3, 300, 400.4, 0.3]);
    assert.deepEqual([total.profit, total.loss, total.even], [1, 1, 1]);
    assert.equal(costOf(trades[2]), 100.1);
    assert.equal(outcomeOf(trades[3]), null);
    assert.deepEqual(bySymbol(trades).map(item => item.symbol), ['AAPL', 'TSLA']);
});

test('filters combine, and sorting keeps equal times in a fixed order', () => {
    assert.deepEqual(find({ query: 'apple', side: 'SELL' }), ['c3', 'b2']);
    assert.deepEqual(find({ query: '#A1' }), ['a1']);
    assert.deepEqual(find({ result: 'loss' }), ['c3']);
    assert.deepEqual(find({ from: '2026-12-22', to: '2026-12-22' }), ['c3', 'b2']);
    assert.deepEqual(find({ sort: 'oldest' }), ['a1', 'b2', 'c3', 'd4']);
    const twins = ['x', 'z', 'y'].map(id => trade(id, 'BUY', 'AAPL', 1, 0, at(1, 1)));
    assert.deepEqual(filterTrades(twins, NO_FILTERS, String).map(item => item.id), ['z', 'y', 'x']);
    assert.equal(isNarrowed({ ...NO_FILTERS, sort: 'oldest' }), false);
    assert.equal(isNarrowed({ ...NO_FILTERS, side: 'BUY' }), true);
});

test('page links stay short', () => {
    assert.deepEqual(pageLinks(0, 1), [0]);
    assert.deepEqual(pageLinks(5, 12), [0, null, 4, 5, 6, null, 11]);
});

test('the exported rows keep precision and cannot run as formulas', () => {
    const lines = journalCsv([trade('id', 'SELL', '=A,"1"', 90.1, -9.9, '2026-12-22T00:00:00Z')]).split('\r\n');
    assert.equal(lines[1], 'id,2026-12-22T00:00:00Z,"\'=A,""1""",SELL,1,90.10,90.10,-9.90');
    assert.equal(lines.at(-1), '');
});
