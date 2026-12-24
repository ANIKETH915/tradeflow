/** Figures for the personal overview. Everything here is read from account data; nothing is estimated. */

const GAP = 15 * 60 * 1000;

export function greeting(hour) {
    if (hour >= 5 && hour < 12) return 'Good morning';
    if (hour >= 12 && hour < 17) return 'Good afternoon';
    return 'Good evening';
}

/** Net worth without gains or losses is the cash the account started with. */
export const startingCapital = account =>
    (Math.round(account.netWorth * 100) - Math.round(account.totalPnl * 100)) / 100;

export const share = (part, whole) => (whole > 0 ? part / whole * 100 : 0);

export function shareText(percent) {
    if (percent > 0 && percent < .1) return '<0.1%';
    if (percent < 100 && percent > 99.9) return '>99.9%';
    return `${percent.toFixed(1)}%`;
}

/** Recorded balances in time order, ending with the balance on screen now. */
export function balanceSeries(history, live) {
    const points = history
        .map(sample => ({ time: Date.parse(sample.capturedAt), value: Number(sample.netWorth) }))
        .filter(point => Number.isFinite(point.time) && Number.isFinite(point.value))
        .sort((a, b) => a.time - b.time);
    if (live && Number.isFinite(live.time) && Number.isFinite(live.value)) {
        const last = points.at(-1);
        points.push({ time: Math.max(live.time, last ? last.time + 1 : 0), value: live.value });
    }
    return points;
}

/** Splits a series wherever the simulator recorded nothing for a while. */
export function segments(points) {
    const runs = [];
    points.forEach((point, index) => {
        if (index === 0 || point.time - points[index - 1].time > GAP) runs.push([]);
        runs.at(-1).push(point);
    });
    return runs;
}

/** Keeps the first, last, lowest and highest point of each slice, so a long series stays exact where it matters. */
export function thin(points, limit = 600) {
    if (points.length <= limit) return points;
    const size = Math.ceil(points.length / (limit / 4));
    const kept = [];
    for (let start = 0; start < points.length; start += size) {
        const slice = points.slice(start, start + size);
        const low = slice.reduce((a, b) => (b.value < a.value ? b : a));
        const high = slice.reduce((a, b) => (b.value > a.value ? b : a));
        kept.push(...[...new Set([slice[0], low, high, slice.at(-1)])].sort((a, b) => a.time - b.time));
    }
    return kept;
}

/**
 * The value range to draw. The starting capital is included unless it would flatten the line.
 * `below` is the share of the height to keep free under the lowest point, for its label.
 */
export function valueDomain(points, capital, below = 0) {
    const lowest = Math.min(...points.map(point => point.value));
    let low = lowest;
    let high = Math.max(...points.map(point => point.value));
    const reach = Math.max((high - low) * 2.5, high * .002);
    const showCapital = capital >= low - reach && capital <= high + reach;
    if (showCapital) {
        low = Math.min(low, capital);
        high = Math.max(high, capital);
    }
    const room = Math.max((high - low) * .16, high * .0004, 1);
    const max = high + room;
    return { min: Math.min(low - room, (lowest - below * max) / (1 - below)), max, showCapital };
}

/** Round axis values that fall inside the domain. */
export function ticks(min, max, count = 4) {
    const rough = (max - min) / count;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].find(size => size * power >= rough) * power;
    const values = [];
    for (let value = Math.ceil(min / step) * step; value <= max; value += step) values.push(value);
    return values;
}

/** Cash, cash held by orders, then each holding. Held shares stay inside their holding. */
export function allocationOf(account) {
    const slices = [
        { key: 'cash', label: 'Available cash', value: Number(account.availableCash) },
        { key: 'reserved', label: 'Reserved cash', value: Number(account.reservedCash) },
        ...[...account.holdings].sort((a, b) => b.marketValue - a.marketValue).map(holding => ({
            key: holding.symbol, symbol: holding.symbol, label: holding.companyName, value: Number(holding.marketValue),
        })),
    ].filter(slice => slice.value > 0 || slice.key === 'cash');
    const total = slices.reduce((sum, slice) => sum + slice.value, 0);
    return { total, slices: slices.map(slice => ({ ...slice, percent: share(slice.value, total) })) };
}
