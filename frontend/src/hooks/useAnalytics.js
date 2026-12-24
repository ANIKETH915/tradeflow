import { useEffect, useState } from 'react';
import { request } from '../services/api.js';
import { getAnalytics, getPerformance } from '../services/portfolioAnalyticsApi.js';
import { salesBySymbol } from '../utils/equity.js';

const EXPIRED = 'Your session expired. Please sign in again.';
const PAGES = 10;

/** Recorded balances and results for one range, reloaded with each account refresh. */
export function useAnalytics({ token, range, updatedAt, backendReady, onLogout }) {
    const [state, setState] = useState({ analytics: null, performance: null, error: '' });
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!backendReady) return undefined;
        const controller = new AbortController();
        const { signal } = controller;
        Promise.all([getAnalytics(token, range, signal), getPerformance(token, range, signal)]).then(([analytics, performance]) => {
            if (!signal.aborted) setState({ analytics, performance, error: '' });
        }).catch(failure => {
            if (signal.aborted) return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setState(old => ({ ...old, error: failure.message }));
        });
        return () => controller.abort();
    }, [token, range, updatedAt, attempt, backendReady, onLogout]);
    return { ...state, retry: () => setAttempt(count => count + 1) };
}

/** Results of completed sales for each stock. They reload only after another sale. */
export function useSales({ token, sells, realizedPnl, backendReady, onLogout }) {
    const [state, setState] = useState({ sales: null, complete: true, error: '' });
    useEffect(() => {
        if (!backendReady || sells === undefined) return undefined;
        const controller = new AbortController();
        const { signal } = controller;
        (async () => {
            const trades = new Map();
            let pages = sells ? 1 : 0;
            for (let page = 0; page < Math.min(pages, PAGES); page += 1) {
                const result = await request(`/trades?side=SELL&size=100&page=${page}`, { token, signal });
                result.items.forEach(trade => trades.set(trade.id, trade));
                pages = result.totalPages;
            }
            if (!signal.aborted) setState({ sales: salesBySymbol(trades.values()), complete: pages <= PAGES, error: '' });
        })().catch(failure => {
            if (signal.aborted) return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setState(old => ({ ...old, error: failure.message }));
        });
        return () => controller.abort();
    }, [token, sells, realizedPnl, backendReady, onLogout]);
    return state;
}
