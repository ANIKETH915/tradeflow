import { request } from './api.js';

export function getRisk(token, range, signal) {
    return request(`/research/risk?${new URLSearchParams({ range })}`, { token, signal });
}

/** Every recorded price in the range, exactly as a backtest reads them. */
export function getRecordedPrices(symbol, range, signal) {
    return request(`/market/stocks/${encodeURIComponent(symbol)}/history?${new URLSearchParams({ range })}`, { signal });
}

export function runBacktest(token, options, signal) {
    return request(`/research/backtest?${new URLSearchParams(options)}`, { token, signal });
}
