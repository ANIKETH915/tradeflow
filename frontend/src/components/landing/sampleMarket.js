/*
 * Sample prices for the landing page. They are generated in the browser, are the
 * same on every visit, and follow the simulator's limits: a step every five
 * minutes, never more than 0.5%, on a five-paise tick.
 */
export const START_CASH = 100_000;
export const DAY_STEPS = 288;
export const WEEK_STEPS = 7 * DAY_STEPS;

export const STOCKS = [
    { symbol: 'AAPL', name: 'Apple', start: 17_850, volatility: 13, seed: 41 },
    { symbol: 'MSFT', name: 'Microsoft', start: 38_500, volatility: 12, seed: 12 },
    { symbol: 'TSLA', name: 'Tesla', start: 24_500, volatility: 24, seed: 77 },
    { symbol: 'AMZN', name: 'Amazon', start: 16_800, volatility: 16, seed: 25 },
    { symbol: 'GOOGL', name: 'Google', start: 14_200, volatility: 15, seed: 58 },
];

export function random(seed) {
    let state = seed * 7919 % 2147483647;
    return () => (state = state * 16807 % 2147483647) / 2147483647;
}

function normal(next) {
    return Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
}

const onTick = price => Math.round(price * 20) / 20;

/** A bounded random walk that finishes on `end`. */
export function samplePath(end, length, volatility, seed) {
    const next = random(seed);
    const path = [end];
    for (let i = 1; i < length; i++) {
        const move = Math.max(-.0049, Math.min(.0049, volatility / 10_000 * normal(next)));
        path.push(onTick(path[i - 1] / (1 + move)));
    }
    return path.reverse();
}

const cache = new Map();
export function samplePrices(symbol) {
    if (!cache.has(symbol)) {
        const stock = STOCKS.find(item => item.symbol === symbol);
        cache.set(symbol, samplePath(stock.start, WEEK_STEPS, stock.volatility, stock.seed));
    }
    return cache.get(symbol);
}

export function candles(prices, size) {
    const bars = [];
    for (let i = 0; i < prices.length; i += size) {
        const part = prices.slice(i, i + size);
        bars.push({ open: part[0], high: Math.max(...part), low: Math.min(...part), close: part.at(-1) });
    }
    return bars;
}

const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rupees = value => '₹' + whole.format(Math.round(value));
export const rupeesExact = value => '₹' + exact.format(value);
export const signed = (value, format = rupeesExact) =>
    (value > 0 ? '+' : value < 0 ? '−' : '') + format(Math.abs(value));
export function percent(value, digits = 2) {
    const text = Math.abs(value).toFixed(digits);
    return (Number(text) === 0 ? '' : value > 0 ? '+' : '−') + text + '%';
}
export const toneOf = value => (value > 0 ? 'up' : value < 0 ? 'down' : undefined);
