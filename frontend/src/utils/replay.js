/** Calculations for Strategy Lab. They follow the backtest's own rules and use only recorded prices. */

export const STRATEGIES = [
    { key: 'BUY_HOLD', name: 'Buy & Hold', rule: 'Buys once at the start and keeps the shares.' },
    { key: 'SMA_CROSSOVER', name: 'SMA 5/20 Crossover', rule: 'Buys when the short average rises above the long one. Sells when it falls below.' },
    { key: 'RSI', name: 'RSI 14 (30/70)', rule: 'Buys after a sharp fall and sells after a strong rise.' },
];
export const strategyOf = key => STRATEGIES.find(strategy => strategy.key === key);

/** Prices are recorded about every five minutes, so a longer wait means the simulator was not running. */
const GAP = 15 * 60 * 1000;
const paise = price => Math.round(Number(price) * 100);

export const readPrices = points => points
    .map(point => ({ time: Date.parse(point.recordedAt), price: Number(point.price) }))
    .sort((a, b) => a.time - b.time);

/** True when every completed test covered exactly the same recorded prices. */
export function sameWindow(results) {
    const [first, ...others] = results.filter(result => result?.status === 'COMPLETE').map(result => result.equity);
    return !first || others.every(equity => equity.length === first.length
        && equity[0].time === first[0].time && equity.at(-1).time === first.at(-1).time);
}

/** The recorded prices that a set of tests used. */
export function testedPrices(prices, results) {
    const equity = results.find(result => result?.status === 'COMPLETE')?.equity;
    if (!equity) return prices;
    const times = new Set(equity.map(point => Date.parse(point.time)));
    return prices.filter(point => times.has(point.time));
}

/** An average of the last `size` prices. Early positions stay empty until there are enough. */
export function averageOf(prices, size) {
    let sum = 0;
    return prices.map((point, index) => {
        sum += paise(point.price) - (index >= size ? paise(prices[index - size].price) : 0);
        return index >= size - 1 ? sum / size / 100 : null;
    });
}

/** Wilder's RSI, as the backtest calculates it. */
export function strengthOf(prices, size = 14) {
    const values = prices.map(() => null);
    if (prices.length <= size) return values;
    const read = (gain, loss) => (loss === 0 ? (gain === 0 ? 50 : 100) : 100 * gain / (gain + loss));
    let gain = 0;
    let loss = 0;
    for (let index = 1; index < prices.length; index += 1) {
        const change = paise(prices[index].price) - paise(prices[index - 1].price);
        if (index <= size) {
            gain += Math.max(0, change) / size;
            loss += Math.max(0, -change) / size;
        } else {
            gain = (gain * (size - 1) + Math.max(0, change)) / size;
            loss = (loss * (size - 1) + Math.max(0, -change)) / size;
        }
        if (index >= size) values[index] = read(gain, loss);
    }
    return values;
}

export const indicatorsOf = prices => ({ fast: averageOf(prices, 5), slow: averageOf(prices, 20), rsi: strengthOf(prices, 14) });

/**
 * What a strategy did, in order. A signal comes from one recorded price and its order fills at the next one,
 * so the two are separate events. The fills are the backtest's own.
 */
export function eventsOf(strategy, prices, { fast, slow, rsi }, result) {
    if (result?.status !== 'COMPLETE') return [];
    const indexOf = new Map(prices.map((point, index) => [point.time, index]));
    const fills = new Map(result.fills.map(fill => [indexOf.get(Date.parse(fill.time)), fill]));
    const events = [];
    let shares = 0;
    let cash = paise(result.startingCapital);
    let relation = null;
    let refused = false;
    prices.forEach((point, index) => {
        const fill = fills.get(index);
        if (fill) {
            const amount = paise(fill.price) * fill.quantity;
            cash += fill.side === 'BUY' ? -amount : amount;
            shares = fill.side === 'BUY' ? fill.quantity : 0;
            refused = false;
            events.push({ kind: 'fill', side: fill.side, index, price: fill.price, quantity: fill.quantity });
        }
        let side = null;
        if (strategy === 'BUY_HOLD') side = index === 0 ? 'BUY' : null;
        else if (strategy === 'RSI') side = rsi[index] === null ? null : rsi[index] <= 30 && !shares ? 'BUY' : rsi[index] >= 70 && shares ? 'SELL' : null;
        else if (slow[index] !== null) {
            const now = Math.sign(Math.round((fast[index] - slow[index]) * 2000));
            if (relation === null) relation = now;
            else {
                if (relation <= 0 && now > 0 && !shares) side = 'BUY';
                else if (relation >= 0 && now < 0 && shares) side = 'SELL';
                if (now !== 0) relation = now;
            }
        }
        const next = fills.get(index + 1);
        if (next) side = next.side;
        if (!side) {
            refused = false;
            return;
        }
        const last = index === prices.length - 1;
        const reason = next ? null : last ? 'end' : side === 'BUY' && cash < paise(prices[index + 1].price) ? 'cash' : 'none';
        // One long dip asks to buy at every price. Without enough money, the first request says it all.
        if (reason === 'none' || (reason && refused)) return;
        refused = reason === 'cash';
        events.push({ kind: 'signal', side, index, price: point.price, reason, fast: fast[index], slow: slow[index], rsi: rsi[index] });
    });
    return events;
}

/** The stretches in which the strategy owned shares. An open one ends with the last price. */
export function holdingsOf(events, total) {
    const periods = [];
    for (const event of events) {
        if (event.kind !== 'fill') continue;
        if (event.side === 'BUY') periods.push({ from: event.index, to: total - 1, open: true, price: event.price, quantity: event.quantity });
        else if (periods.length) Object.assign(periods.at(-1), { to: event.index, open: false, exit: event.price });
    }
    return periods;
}

/** Account value and deepest fall after each recorded price, so replay never recalculates them. */
export function progressOf(result, prices) {
    if (result?.status !== 'COMPLETE') return null;
    const values = new Map(result.equity.map(point => [Date.parse(point.time), Number(point.value)]));
    let peak = 0;
    let fall = 0;
    return prices.map(point => {
        const value = values.get(point.time);
        peak = Math.max(peak, value);
        fall = Math.max(fall, (peak - value) / peak * 100);
        return { value, fall };
    });
}

/** Buys, sells and closed results up to one moment. A sale wins when it is above the price paid. */
export function tradesUntil(events, index) {
    const fills = events.filter(event => event.kind === 'fill' && event.index <= index);
    let wins = 0;
    fills.forEach((fill, at) => { if (fill.side === 'SELL' && Number(fill.price) > Number(fills[at - 1]?.price)) wins += 1; });
    const sells = fills.filter(fill => fill.side === 'SELL').length;
    return { orders: fills.length, buys: fills.length - sells, sells, wins, holding: fills.at(-1)?.side === 'BUY' ? fills.at(-1).quantity : 0 };
}

const LENGTHS = [900, 1800, 3600, 7200, 14400, 28800, 86400];

/** The usual number of seconds between recorded prices. */
export function spacingOf(prices) {
    const waits = prices.slice(1).map((point, index) => (point.time - prices[index].time) / 1000).sort((a, b) => a - b);
    return waits[Math.floor(waits.length / 2)] || 300;
}

/** The shortest candle that keeps `count` prices readable in the space there is. */
export function candleLength(count, width, spacing = 300, least = 5) {
    const most = Math.max(1, width / least);
    return LENGTHS.find(seconds => count * spacing / seconds <= most) ?? LENGTHS.at(-1);
}

/**
 * Groups recorded prices into candles on clock boundaries. A price holds until the next one replaces it, so a
 * candle opens at the price in effect when it starts. After a pause in recording it opens at its own first price.
 */
export function candlesOf(prices, seconds) {
    const candles = [];
    prices.forEach(({ time, price }, index) => {
        const start = Math.floor(time / 1000 / seconds) * seconds * 1000;
        const candle = candles.at(-1);
        if (candle?.start === start) {
            candle.high = Math.max(candle.high, price);
            candle.low = Math.min(candle.low, price);
            candle.close = price;
            candle.last = index;
        } else {
            const before = prices[index - 1];
            const open = before && time - before.time <= GAP ? before.price : price;
            candles.push({ start, first: index, last: index, open, high: Math.max(open, price), low: Math.min(open, price), close: price });
        }
    });
    return candles;
}

/** The candles known at one moment. The newest is cut off there, so it shows nothing recorded later. */
export function candlesUntil(candles, prices, index) {
    const known = candles.filter(candle => candle.first <= index);
    const last = known.at(-1);
    if (!last || last.last <= index) return known;
    const seen = [last.open, ...prices.slice(last.first, index + 1).map(point => point.price)];
    known[known.length - 1] = { ...last, last: index, high: Math.max(...seen), low: Math.min(...seen), close: seen.at(-1), forming: true };
    return known;
}

/** Positions where recording stopped for a while before the next price. */
export const pausesOf = prices => prices.flatMap((point, index) =>
    (index && point.time - prices[index - 1].time > GAP ? [{ index, from: prices[index - 1].time, to: point.time }] : []));

/** The part of the period on screen. The close-up follows the replay. */
export function frameOf(total, index, close) {
    const size = Math.min(total, Math.max(48, Math.round(total / 7)));
    if (!close || size >= total) return [0, total - 1];
    const from = Math.max(0, Math.min(total - size, index - Math.round(size * .8)));
    return [from, from + size - 1];
}

/** The existing risk bands. A missing score has no band. */
export function riskBand(score) {
    if (score == null || !Number.isFinite(Number(score))) return null;
    return Number(score) < 35 ? { key: 'low', label: 'Lower risk' } : Number(score) < 65 ? { key: 'mid', label: 'Moderate risk' } : { key: 'high', label: 'Elevated risk' };
}
