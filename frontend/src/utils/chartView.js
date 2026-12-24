import { priceDomain } from './terminalChart.js';

/** Prices are recorded about every five minutes, so a longer wait means the simulator was not running. */
const PAUSE = 15 * 60 * 1000;
const NARROWEST = 1.3;
const WIDEST = 46;
export const FEWEST = 8;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const time = bar => Date.parse(bar.start);

/**
 * Recorded candles stand side by side, one slot each, so time without prices takes no room.
 * Every pause in recording is listed with the slot edge where it belongs and the time it lasted.
 */
export function layoutBars(bars, seconds) {
    const breaks = [];
    bars.forEach((bar, index) => {
        if (index === 0) return;
        const before = bars[index - 1];
        const from = time(before) + seconds * 1000;
        const empty = time(bar) - from;
        if (empty <= 0) return;
        // Prices recorded on either side of a candle's edge can leave a candle empty while the simulator runs.
        // The next one then opens at the previous close. After a real pause it opens at its own first price.
        const running = empty < PAUSE && Number(bar.open) === Number(before.close);
        if (!running) breaks.push({ index, slot: index - .5, start: bar.start, from, to: time(bar) });
    });
    return { breaks, total: bars.length };
}

/** Every pause with its place on screen and the distance to its nearest neighbour, so close marks can be drawn narrower. */
export const placePauses = (pauses, x) => pauses.map((pause, index) => ({
    pause,
    x: x(pause),
    room: Math.min(...[pauses[index - 1], pauses[index + 1]].filter(Boolean).map(other => Math.abs(x(other) - x(pause))), Infinity),
}));

/** The slots on screen. Without a chosen view, the whole range is shown when candles stay readable. */
export function windowOf({ total }, bars, view, width) {
    const most = Math.max(FEWEST, Math.floor(width / NARROWEST));
    const all = total <= most ? total : Math.floor(width / 4);
    const room = Math.max(1, Math.floor(width / WIDEST));
    const widest = Math.min(total, most);
    const limits = { canZoomIn: total > FEWEST, canZoomOut: false, canGoBack: false, canGoForward: false, widest };
    if (!view && total <= room) {
        // A few candles stay a sensible size in the middle instead of stretching across the chart.
        return { first: (total - room) / 2, last: (total + room) / 2 - 1, span: room, ...limits };
    }
    const span = view ? clamp(view.span, Math.min(FEWEST, widest), widest) : all;
    let last = total - 1;
    if (view?.anchor) {
        last = clamp(bars.findLastIndex(bar => bar.start <= view.anchor), span - 1, total - 1);
    }
    return {
        first: last - span + 1, last, span, widest,
        canZoomIn: span > FEWEST, canZoomOut: span < widest, canGoBack: last > span - 1, canGoForward: last < total - 1,
    };
}

/** Moves the right edge to a slot. Null follows the newest candle. */
const anchorAt = ({ total }, bars, last) => (last >= total - 1 ? null : bars[Math.max(0, last)].start);

export function panView(layout, bars, shown, by) {
    const last = clamp(Math.round(shown.last + by), shown.span - 1, layout.total - 1);
    return { span: shown.span, anchor: anchorAt(layout, bars, last) };
}

/** Zooms around one slot, so the candle under the pointer stays where it is. */
export function zoomView(layout, bars, shown, factor, focus = shown.last) {
    let span = Math.round(shown.span * factor);
    if (span === shown.span) span += factor > 1 ? 1 : -1;
    span = clamp(span, Math.min(FEWEST, shown.widest), shown.widest);
    if (span >= layout.total) return null;
    const last = Math.round(focus + (shown.last - focus) * span / shown.span);
    return { span, anchor: anchorAt(layout, bars, clamp(last, span - 1, layout.total - 1)) };
}

/** The price range to draw, including the current price while the newest candle is on screen. */
export function chartDomain(bars, indicators, price) {
    return priceDomain(price > 0 ? [...bars, { low: price, high: price }] : bars, indicators);
}

const MINUTE = 60 * 1000;
const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360, 720, 1440, 2880].map(minutes => minutes * MINUTE);

/**
 * Candles that begin a round period of local time, as many as fit without crowding.
 * A shortened time axis has few round times, so its labels are evenly spaced and show each candle's own time.
 */
export function timeMarks(bars, x, width, spacing, shortened = false) {
    if (!bars.length) return [];
    const local = bar => time(bar) - new Date(bar.start).getTimezoneOffset() * MINUTE;
    const fits = Math.max(2, Math.floor(width / spacing));
    let picks = shortened ? bars.filter((_, index) => index % Math.ceil(bars.length / fits) === 0) : [];
    for (const step of shortened ? [] : STEPS) {
        picks = bars.filter((bar, index) => index === 0
            || Math.floor(local(bar) / step) !== Math.floor(local(bars[index - 1]) / step));
        if (picks.length <= fits) break;
    }
    const marks = [];
    for (const bar of picks) {
        if (marks.length && x(bar) - x(marks.at(-1)) < spacing) {
            // The first candle rarely starts a round period, so the next one replaces it.
            if (marks.length === 1) marks[0] = bar;
            continue;
        }
        marks.push(bar);
    }
    const day = bar => Math.floor(local(bar) / STEPS[10]);
    return marks.map((bar, index) => ({ bar, newDay: index > 0 && day(bar) !== day(marks[index - 1]) }));
}

/** Change across the chart's range, measured to the price on screen. */
export function movementOf(result, price, periodSeconds) {
    const first = result?.bars[0];
    if (!first || !(price > 0)) return null;
    const reference = Number(result.referencePrice) > 0 ? Number(result.referencePrice) : Number(first.open);
    const amount = Math.round((price - reference) * 100) / 100;
    // Without an earlier price, the range starts at the first one recorded.
    const partial = reference === Number(first.open)
        && time(first) > Date.parse(result.asOf) - (periodSeconds - result.intervalSeconds) * 1000;
    return { amount, percent: amount / reference * 100, since: partial ? first.start : null };
}
