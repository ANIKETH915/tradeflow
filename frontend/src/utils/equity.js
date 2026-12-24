import { segments } from './overview.js';

/** Recorded balances in time order, ending with the balance on screen. Nothing is filled in between them. */
export function equityPoints(history, live) {
    const points = history.map(sample => ({
        time: Date.parse(sample.capturedAt), value: Number(sample.netWorth), cash: sample.cashBalance, holdings: sample.holdingsValue,
    })).filter(point => Number.isFinite(point.time) && Number.isFinite(point.value)).sort((a, b) => a.time - b.time);
    if (live && Number.isFinite(live.time) && Number.isFinite(live.value)) {
        points.push({ ...live, time: Math.max(live.time, (points.at(-1)?.time ?? -1) + 1), live: true });
    }
    return points.map((point, index) => ({ ...point, index }));
}

/** The deepest fall from an earlier recorded peak, or null when the balance never fell. */
export function deepestFall(points) {
    let peak = points[0];
    let worst = null;
    for (const point of points) {
        if (point.value > peak.value) peak = point;
        const percent = peak.value > 0 ? (peak.value - point.value) / peak.value * 100 : 0;
        if (percent > (worst?.percent ?? 0)) worst = { peak, trough: point, percent };
    }
    return worst;
}

/**
 * Places every balance across the chart.
 * "time" keeps true spacing while balances were being recorded and shortens each longer gap to a marked break.
 * "records" gives every balance the same space.
 */
export function layoutEquity(points, width, mode) {
    const runs = segments(points);
    if (mode === 'records') {
        const step = points.length > 1 ? width / (points.length - 1) : 0;
        const place = point => (step ? point.index * step : width / 2);
        return { runs, place, breaks: runs.slice(1).map((run, index) => gap(runs[index].at(-1), run[0], place)) };
    }
    const spans = runs.map(run => run.at(-1).time - run[0].time);
    const recorded = spans.reduce((sum, span) => sum + span, 0);
    const pause = runs.length > 1 ? Math.min(12, width * .25 / (runs.length - 1)) : 0;
    const least = recorded ? Math.min(10, width * .25 / runs.length) : 0;
    const free = width - pause * (runs.length - 1) - least * runs.length;
    let left = 0;
    const boxes = runs.map((run, index) => {
        const size = least + (recorded ? spans[index] / recorded : 1 / runs.length) * free;
        const box = { from: run[0].time, to: run.at(-1).time, left, size };
        left += size + pause;
        return box;
    });
    const place = point => {
        const box = boxes.findLast(item => item.from <= point.time) ?? boxes[0];
        return box.left + (box.to > box.from ? (point.time - box.from) / (box.to - box.from) : .5) * box.size;
    };
    return { runs, place, breaks: runs.slice(1).map((run, index) => gap(runs[index].at(-1), run[0], place, boxes[index].left + boxes[index].size, boxes[index + 1].left)) };
}

const gap = (before, after, place, left = place(before), right = place(after)) => ({ from: before.time, to: after.time, left, right });

/** Date labels that belong to real balances and never overlap. */
export function axisLabels(points, place, width, format, room = 84) {
    const count = Math.max(1, Math.floor(width / (room * 1.35)));
    const labels = [];
    for (let step = 0; step <= count; step += 1) {
        const at = step / count * width;
        const point = points.reduce((a, b) => (Math.abs(place(b) - at) < Math.abs(place(a) - at) ? b : a));
        const label = { x: place(point), text: format(point.time) };
        const last = labels.at(-1);
        if (!last || (label.x - last.x >= room && label.text !== last.text)) labels.push(label);
    }
    return labels;
}

/** How long a gap lasted, close enough to agree with the times shown beside it. */
export function lengthOf(milliseconds) {
    const minutes = Math.round(milliseconds / 60000);
    const plural = (count, unit) => `${count} ${unit}${count === 1 ? '' : 's'}`;
    if (minutes < 60) return plural(minutes, 'minute');
    if (minutes < 1440) return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : plural(minutes / 60, 'hour');
    const hours = Math.floor(minutes / 60);
    return hours % 24 ? `${plural(Math.floor(hours / 24), 'day')} ${hours % 24} h` : plural(hours / 24, 'day');
}

const cents = value => Math.round(Number(value) * 100);

/** Adds up completed sales for each stock. The cost of the shares sold is what they sold for, less the result. */
export function salesBySymbol(trades) {
    const totals = {};
    for (const trade of trades) {
        const total = totals[trade.symbol] ??= { realized: 0, cost: 0, sales: 0 };
        total.realized += cents(trade.realizedPnl);
        total.cost += cents(trade.totalAmount) - cents(trade.realizedPnl);
        total.sales += 1;
    }
    return Object.fromEntries(Object.entries(totals).map(([symbol, total]) => [symbol, { ...total, realized: total.realized / 100, cost: total.cost / 100 }]));
}

/** What each stock has added or taken away since the account opened, largest effect first. */
export function contributions(holdings, sales) {
    const symbols = [...new Set([...holdings.map(holding => holding.symbol), ...Object.keys(sales)])];
    return symbols.map(symbol => {
        const holding = holdings.find(item => item.symbol === symbol);
        const sale = sales[symbol];
        const realized = sale?.realized ?? 0;
        const unrealized = Number(holding?.unrealizedPnl ?? 0);
        const cost = (sale?.cost ?? 0) + Number(holding?.costBasis ?? 0);
        const total = (cents(realized) + cents(unrealized)) / 100;
        return { symbol, held: Boolean(holding), sold: Boolean(sale), realized, unrealized, total, percent: cost > 0 ? total / cost * 100 : null };
    }).sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || a.symbol.localeCompare(b.symbol));
}
