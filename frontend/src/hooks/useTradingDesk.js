import { useCallback, useEffect, useRef, useState } from 'react';
import { isUncertain, request } from '../services/api.js';
import { conditionalOrdersApi } from '../services/conditionalOrdersApi.js';
import { watchlistApi } from '../services/watchlistApi.js';

const KEY = 'tradeflow.tradingView';
const EXPIRED = 'Your session expired. Please sign in again.';

export const RANGES = [
    { key: '1H', name: 'past hour', seconds: 3600, interval: '5M' },
    { key: '1D', name: 'past 24 hours', seconds: 86400, interval: '15M' },
    { key: '7D', name: 'past 7 days', seconds: 604800, interval: '1H' },
];
export const INTERVALS = [['5M', '5 min'], ['15M', '15 min'], ['30M', '30 min'], ['1H', '1 hour']];
export const INDICATOR_KEYS = ['sma20', 'sma50', 'ema20', 'rsi14'];
const DEFAULTS = { mode: 'simple', range: '1D', interval: '15M', kind: 'candles', indicators: [] };

function savedView() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
        const pick = (name, allowed) => (allowed.includes(saved[name]) ? saved[name] : DEFAULTS[name]);
        return {
            mode: pick('mode', ['simple', 'advanced']),
            range: pick('range', RANGES.map(range => range.key)),
            interval: pick('interval', INTERVALS.map(([key]) => key)),
            kind: pick('kind', ['candles', 'line']),
            indicators: Array.isArray(saved.indicators)
                ? INDICATOR_KEYS.filter(key => saved.indicators.includes(key)) : [],
        };
    } catch {
        return DEFAULTS;
    }
}

/** Simple or Advanced, and the chart settings. Remembered on this device only. */
export function useTradingView() {
    const [view, setView] = useState(savedView);
    const change = useCallback(patch => setView(old => ({ ...old, ...patch })), []);
    useEffect(() => {
        try {
            localStorage.setItem(KEY, JSON.stringify(view));
        } catch {
            // The choice still applies until this page is closed.
        }
    }, [view]);
    return [view, change];
}

/** Recorded candles for one stock. They reload with each account refresh, never on a timer of their own. */
export function useChartHistory({ symbol, range, interval, updatedAt, backendReady }) {
    const cache = useRef(new Map());
    const [, redraw] = useState(0);
    const [error, setError] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const key = `${symbol}:${range}:${interval}`;

    useEffect(() => {
        if (!symbol || !backendReady) return undefined;
        const controller = new AbortController();
        const query = new URLSearchParams({ range, interval });
        request(`/market/stocks/${encodeURIComponent(symbol)}/history?${query}`, { signal: controller.signal })
            .then(data => {
                if (controller.signal.aborted) return;
                cache.current.delete(key);
                cache.current.set(key, data);
                if (cache.current.size > 12) cache.current.delete(cache.current.keys().next().value);
                setError(null);
                redraw(count => count + 1);
            })
            .catch(failure => {
                if (!controller.signal.aborted) setError({ key, message: failure.message });
            });
        return () => controller.abort();
    }, [symbol, range, interval, key, updatedAt, attempt, backendReady]);

    return {
        key,
        data: cache.current.get(key) ?? null,
        error: error?.key === key ? error.message : '',
        retry: () => setAttempt(count => count + 1),
    };
}

/** Orders waiting for a price, refreshed with the account. */
export function useWaitingOrders({ token, updatedAt, backendReady, onLogout }) {
    const [state, setState] = useState({ items: null, error: '' });
    useEffect(() => {
        if (!backendReady) return undefined;
        const controller = new AbortController();
        conditionalOrdersApi.list(token, { status: 'PENDING', size: 50 }, controller.signal).then(page => {
            if (!controller.signal.aborted) setState({ items: page.items, error: '' });
        }).catch(failure => {
            if (controller.signal.aborted) return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setState(old => ({ ...old, error: failure.message }));
        });
        return () => controller.abort();
    }, [token, updatedAt, backendReady, onLogout]);
    return state;
}

/** Saves and removes stocks and price alerts in the same watchlist the Watchlist page uses. */
export function useWatchActions({ token, watchlist, backendReady, onLogout, notify }) {
    const [working, setWorking] = useState(false);
    const lock = useRef(false);
    const items = watchlist.snapshot?.items ?? [];
    const alerts = watchlist.snapshot?.alerts ?? [];

    async function run(action, success) {
        if (lock.current || !backendReady || !watchlist.snapshot) return false;
        lock.current = true;
        setWorking(true);
        try {
            const result = await action();
            if (success) notify(success);
            return result ?? true;
        } catch (failure) {
            if (failure.status === 401) onLogout(EXPIRED);
            else notify(failure.message + (isUncertain(failure) ? ' Check your watchlist before trying again.' : ''), true);
            return false;
        } finally {
            lock.current = false;
            setWorking(false);
            watchlist.reload();
        }
    }

    const has = symbol => items.some(item => item.symbol === symbol);
    return {
        items, alerts, has, error: watchlist.error, ready: Boolean(watchlist.snapshot), disabled: working || !backendReady || !watchlist.snapshot,
        toggle: stock => (has(stock.symbol)
            ? run(() => watchlistApi.remove(token, stock.symbol), `${stock.companyName} removed from your watchlist.`)
            : run(() => watchlistApi.add(token, stock.symbol), `${stock.companyName} added to your watchlist.`)),
        createAlert: (stock, body) => run(() => watchlistApi.createAlert(token, { symbol: stock.symbol, ...body }), `Price alert set for ${stock.companyName}.`),
        // The new alert is saved first, so a lost connection never leaves the trader without one.
        moveAlert: (id, stock, body) => run(async () => {
            const saved = await watchlistApi.createAlert(token, { symbol: stock.symbol, ...body });
            if (saved.id !== id) await watchlistApi.removeAlert(token, id);
            return saved;
        }, `Price alert updated for ${stock.companyName}.`),
        // One alert is kept per stock, direction and price, so a reached one makes way for its replacement.
        repeatAlert: (reachedId, stock, body, movedId) => run(async () => {
            await watchlistApi.removeAlert(token, reachedId);
            const saved = await watchlistApi.createAlert(token, { symbol: stock.symbol, ...body });
            if (movedId) await watchlistApi.removeAlert(token, movedId);
            return saved;
        }, `Price alert set for ${stock.companyName}.`),
        removeAlert: id => run(() => watchlistApi.removeAlert(token, id), 'Price alert removed.'),
        readAlert: id => run(() => watchlistApi.acknowledge(token, id)),
    };
}
