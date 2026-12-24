import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEWEST, layoutBars, movementOf, panView, placePauses, timeMarks, windowOf, zoomView } from '../src/utils/chartView.js';
import { changeDraft, impactOf, newDraft, orderLimit, quickSizes, rewardOf, serverType, typesFor } from '../src/utils/ticket.js';

const MINUTE = 60_000;
const start = Date.parse('2026-01-05T04:00:00Z');
const bars = (minutes) => minutes.map(minute => ({ start: new Date(start + minute * MINUTE).toISOString(), open: 100, high: 101, low: 99, close: 100 }));
const run = count => bars(Array.from({ length: count }, (_, index) => index * 5));

test('time without prices takes no room, and every pause is marked with its real times', () => {
    const layout = layoutBars(bars([0, 5, 10, 600, 605, 4000]), 300);
    assert.equal(layout.total, 6);
    assert.deepEqual(layout.breaks.map(({ index, slot, from, to }) => [index, slot, (from - start) / MINUTE, (to - start) / MINUTE]),
        [[3, 2.5, 15, 600], [5, 4.5, 610, 4000]]);
    assert.deepEqual(layoutBars([], 300), { breaks: [], total: 0 });
});

test('every pause keeps a mark, however close its neighbours are', () => {
    const placed = placePauses([{ slot: 1 }, { slot: 4 }, { slot: 40 }], pause => pause.slot * 2);
    assert.deepEqual(placed.map(({ x, room }) => [x, room]), [[2, 6], [8, 6], [80, 72]]);
    assert.equal(placePauses([{ slot: 1 }], pause => pause.slot)[0].room, Infinity);
    assert.deepEqual(placePauses([], pause => pause.slot), []);
});

test('a candle left empty by timing alone is not a pause', () => {
    // Recorded every five minutes, but one price landed just before its candle began.
    const steady = bars([0, 5, 15]);
    assert.equal(layoutBars(steady, 300).breaks.length, 0);
    // After a real pause the next candle opens at its own first price.
    const resumed = steady.map((bar, index) => (index === 2 ? { ...bar, open: 104, close: 104, high: 104 } : bar));
    assert.equal(layoutBars(resumed, 300).breaks.length, 1);
    // An empty 15-minute candle means at least 15 minutes without a price, whatever the prices are.
    assert.equal(layoutBars(bars([0, 15, 45]), 900).breaks.length, 1);
});

test('time labels on a shortened axis are evenly spaced and belong to real candles', () => {
    const sparse = bars([0, 5, 10, 300, 305, 900, 905, 910, 1500, 1505, 3000, 3005]);
    const x = bar => sparse.indexOf(bar) * 50;
    const marks = timeMarks(sparse, x, 600, 100, true);
    assert.deepEqual(marks.map(mark => sparse.indexOf(mark.bar)), [0, 2, 4, 6, 8, 10]);
    assert.ok(marks.some(mark => mark.newDay));
});

test('a few candles stay centred at a sensible width', () => {
    const two = run(2);
    const shown = windowOf(layoutBars(two, 300), two, null, 700);
    assert.equal(shown.span, 15);
    assert.equal((shown.first + shown.last) / 2, .5);
    assert.equal(shown.canZoomIn, false);
});

test('zoom and pan stay inside the recorded history', () => {
    const many = run(200);
    const layout = layoutBars(many, 300);
    const all = windowOf(layout, many, null, 700);
    assert.equal(all.span, 200);
    let view = zoomView(layout, many, all, .5);
    let shown = windowOf(layout, many, view, 700);
    assert.equal(shown.span, 100);
    assert.equal(shown.last, 199);
    view = panView(layout, many, shown, -1000);
    shown = windowOf(layout, many, view, 700);
    assert.equal(shown.first, 0);
    assert.equal(shown.canGoBack, false);
    assert.equal(panView(layout, many, shown, 1000).anchor, null);
    assert.equal(zoomView(layout, many, shown, 10), null);
    for (let step = 0; step < 20; step += 1) shown = windowOf(layout, many, zoomView(layout, many, shown, .5), 700);
    assert.equal(shown.span, FEWEST);
});

test('range change uses the earlier price and says when history is shorter', () => {
    const list = run(12);
    const result = { bars: list, intervalSeconds: 300, asOf: new Date(start + 60 * MINUTE).toISOString(), referencePrice: 80 };
    assert.deepEqual(movementOf(result, 100, 3600), { amount: 20, percent: 25, since: null });
    assert.equal(movementOf({ ...result, referencePrice: 100 }, 110, 86400).since, list[0].start);
    assert.equal(movementOf(null, 100, 3600), null);
});

test('a draft keeps its quantity and never carries a price into another order type', () => {
    let draft = changeDraft(newDraft('AAPL'), { form: { quantity: '4' } });
    draft = changeDraft(draft, { type: 'LIMIT', form: { limitPrice: '90' } });
    assert.equal(serverType(draft), 'LIMIT_BUY');
    draft = changeDraft(draft, { side: 'sell' });
    assert.equal(serverType(draft), 'LIMIT_SELL');
    assert.equal(draft.form.quantity, '4');
    assert.equal(draft.form.limitPrice, '');
    draft = changeDraft(changeDraft(draft, { type: 'EXIT_PLAN' }), { side: 'buy' });
    assert.equal(draft.type, 'MARKET');
    assert.equal(serverType(draft), null);
    assert.deepEqual(typesFor('buy'), ['MARKET', 'LIMIT']);
});

test('quick quantities come only from what the account can cover', () => {
    assert.deepEqual(quickSizes(0), []);
    assert.deepEqual(quickSizes(1), [1]);
    assert.deepEqual(quickSizes(9), [1, 4, 9]);
    assert.equal(orderLimit({ side: 'buy', price: 1_000n, cash: 9_999n, sellable: 50 }), 9);
    assert.equal(orderLimit({ side: 'buy', price: 0n, cash: 9_999n, sellable: 50 }), 0);
    assert.equal(orderLimit({ side: 'sell', price: 1_000n, cash: 0n, sellable: 3 }), 3);
});

test('market impact is exact to the paisa and hidden when unaffordable', () => {
    const account = { portfolio: { availableCash: 1000.3 }, owned: 2, sellable: 1, previews: null };
    const buy = impactOf({ ...account, draft: newDraft('AAPL'), quantity: 3, price: 100.1 });
    assert.deepEqual([buy.cash, buy.owned, buy.value, buy.covered], [[1000.3, 700], [2, 5], 300.3, true]);
    const large = impactOf({ ...account, draft: newDraft('AAPL'), quantity: 30, price: 100.1 });
    assert.deepEqual([large.cash[1], large.owned[1], large.covered], [null, null, false]);
    const sell = impactOf({ ...account, draft: newDraft('AAPL', 'sell'), quantity: 2, price: 100.1 });
    assert.equal(sell.covered, false);
});

test('a waiting sell holds shares without changing cash', () => {
    const draft = changeDraft(newDraft('AAPL', 'sell'), { type: 'STOP_LOSS' });
    const impact = impactOf({
        draft, quantity: 2, price: 100, portfolio: { availableCash: 500 }, owned: 5, sellable: 4,
        previews: [{ issues: [], priceBasis: 'STOP_PRICE', quantity: 2, quantityAfter: 3, cashAfter: 680, estimatedValue: 180 }],
    });
    assert.equal(impact.waiting, true);
    assert.equal(impact.cash[1], null);
    assert.deepEqual([impact.shares, impact.owned], [[4, 2], [5, 3]]);
});

test('reward is measured only for an exit plan with a real gain and loss', () => {
    assert.equal(rewardOf([{ estimatedRealizedPnl: 200 }, { estimatedRealizedPnl: -80 }]).ratio, 2.5);
    assert.equal(rewardOf([{ estimatedRealizedPnl: 200 }, { estimatedRealizedPnl: 10 }]).ratio, null);
    assert.equal(rewardOf([{ estimatedRealizedPnl: 200 }]), null);
});
