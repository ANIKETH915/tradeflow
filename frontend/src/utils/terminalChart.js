export function priceDomain(bars, indicators = []) {
    const values = bars.flatMap((bar) => [bar.low, bar.high, ...indicators.map((key) => bar[key])])
        .filter((value) => value !== null && value !== undefined && Number.isFinite(Number(value)))
        .map(Number);

    if (!values.length) {
        return [0, 1];
    }

    const low = Math.min(...values);
    const high = Math.max(...values);
    const padding = Math.max((high - low) * 0.1, high * 0.0005, 0.01);
    return [Math.max(0, low - padding), high + padding];
}

/** Splits a series at each pause in recording and wherever an indicator has no value yet. */
export function lineSegments(bars, key, pauses, x, y) {
    const segments = [];
    let open = false;
    for (const bar of bars) {
        const value = bar[key];
        if (value === null || value === undefined || !Number.isFinite(Number(value))) {
            open = false;
            continue;
        }
        if (!open || pauses.has(bar.start)) segments.push([]);
        segments.at(-1).push([x(bar), y(Number(value))]);
        open = true;
    }
    return segments;
}
