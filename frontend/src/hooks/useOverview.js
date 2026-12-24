import { useEffect, useRef, useState } from 'react';
import { request } from '../services/api.js';
import { conditionalOrdersApi } from '../services/conditionalOrdersApi.js';
import { getAnalytics } from '../services/portfolioAnalyticsApi.js';
import { movementOf } from '../utils/chartView.js';

const FIVE_MINUTES = 5 * 60 * 1000;
const EXPIRED = 'Your session expired. Please sign in again.';

/**
 * An element's width in 16ths of its own text size, so drawings grow with the text around them.
 * A minimised window reports no width; the last good size is kept until it returns.
 */
export function useTextWidth(initial = 600) {
    const ref = useRef(null);
    const [size, setSize] = useState({ width: initial, unit: 1 });
    useEffect(() => {
        const element = ref.current;
        function measure() {
            const unit = parseFloat(getComputedStyle(element).fontSize) / 16;
            const width = Math.floor(element.clientWidth / unit);
            if (width > 0) setSize(old => (old.width === width && old.unit === unit ? old : { width, unit }));
        }
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        window.addEventListener('resize', measure);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, []);
    return [ref, size.width, size.unit];
}

/** Recorded balances. The simulator adds one every five minutes, so a newer copy is not needed sooner unless cash moved. */
export function useBalanceHistory({ token, range, cash, updatedAt, backendReady, onLogout }) {
    const [state, setState] = useState({ range: null, history: null, error: '' });
    const [attempt, setAttempt] = useState(0);
    const loaded = useRef({ key: '', at: 0 });
    const key = `${range}|${cash}|${attempt}`;

    useEffect(() => {
        if (!backendReady) return undefined;
        if (loaded.current.key === key && Date.now() - loaded.current.at < FIVE_MINUTES) return undefined;
        const controller = new AbortController();
        getAnalytics(token, range, controller.signal).then(result => {
            if (controller.signal.aborted) return;
            loaded.current = { key, at: Date.now() };
            setState({ range, history: result.history, error: '' });
        }).catch(failure => {
            if (controller.signal.aborted) return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setState(old => ({ ...old, error: failure.message }));
        });
        return () => controller.abort();
    }, [token, range, key, updatedAt, backendReady, onLogout]);

    return {
        history: state.range === range ? state.history : null,
        error: state.error,
        retry: () => setAttempt(count => count + 1),
    };
}

/** Waiting orders, refreshed with each quote update. */
export function useOrderSummary({ token, updatedAt, backendReady, onLogout }) {
    const [pending, setPending] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!backendReady) return undefined;
        const controller = new AbortController();
        conditionalOrdersApi.list(token, { status: 'PENDING', size: 50 }, controller.signal).then(page => {
            if (controller.signal.aborted) return;
            setPending(page.items);
            setError('');
        }).catch(failure => {
            if (controller.signal.aborted) return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setError(failure.message);
        });
        return () => controller.abort();
    }, [token, updatedAt, backendReady, onLogout]);

    return { pending, error };
}

// Simulated prices are public, so one copy is shared by every visit to the overview.
const recent = new Map();

/** The last 24 hours of recorded prices for each stock, reloaded at most every five minutes. */
export function useRecentPrices(stocks, backendReady) {
    const [, redraw] = useState(0);
    const symbols = stocks.map(stock => stock.symbol).join();
    const updated = stocks[0]?.updatedAt;

    useEffect(() => {
        if (!backendReady || !symbols) return undefined;
        const controller = new AbortController();
        const due = symbols.split(',').filter(symbol => !(Date.now() - recent.get(symbol)?.at < FIVE_MINUTES));
        Promise.allSettled(due.map(async symbol => {
            const { bars, ...range } = await request(
                `/market/stocks/${encodeURIComponent(symbol)}/history?range=1D&interval=15M`,
                { signal: controller.signal }
            );
            recent.set(symbol, { at: Date.now(), prices: bars.map(bar => bar.close), range: { ...range, bars: bars.slice(0, 1) } });
        })).then(() => {
            if (!controller.signal.aborted && due.length) redraw(count => count + 1);
        });
        return () => controller.abort();
    }, [symbols, updated, backendReady]);

    return Object.fromEntries(stocks.map(stock => {
        const prices = recent.get(stock.symbol)?.prices ?? [];
        // The unfinished last interval closes at the price on screen.
        return [stock.symbol, prices.length > 1 ? [...prices.slice(0, -1), stock.price] : []];
    }));
}

/** A stock's change over the past 24 hours, once its recorded prices have loaded. */
export const dayMove = stock => movementOf(recent.get(stock.symbol)?.range, stock.price, 86400);
