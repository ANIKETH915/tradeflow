import { useCallback, useEffect, useRef, useState } from 'react';

import { request } from '../services/api.js';
import { conditionalOrdersApi, orderTypes } from '../services/conditionalOrdersApi.js';

const SIZE = 100;
/** The first load stops here, so a very long history opens quickly. Older trades load on request. */
const FIRST = 2000;
const EXPIRED = 'Your session expired. Please sign in again.';

/** Every executed trade, newest first. Trades never change, so a newer count only needs the newest page. */
export function useJournal({ token, total, backendReady, onLogout }) {
    const [state, setState] = useState({ trades: [], total: null, busy: true, error: '' });
    const [limit, setLimit] = useState(FIRST);
    const [attempt, setAttempt] = useState(0);
    const known = useRef(new Map());
    useEffect(() => {
        if (!backendReady) {
            setState(old => ({ ...old, busy: false }));
            return undefined;
        }
        const controller = new AbortController();
        const { signal } = controller;
        const trades = known.current;
        const newest = () => [...trades.values()].sort((a, b) => Date.parse(b.executedAt) - Date.parse(a.executedAt) || b.id.localeCompare(a.id));
        setState(old => ({ ...old, busy: true, error: '' }));
        (async () => {
            let count = 0;
            for (let page = 0; page * SIZE < limit; page += 1) {
                const result = await request(`/trades?size=${SIZE}&page=${page}`, { token, signal });
                signal.throwIfAborted();
                const overlaps = result.items.some(trade => trades.has(trade.id));
                result.items.forEach(trade => trades.set(trade.id, trade));
                count = result.totalElements;
                setState({ trades: newest(), total: count, busy: true, error: '' });
                if (trades.size >= count || page + 1 >= result.totalPages || (overlaps && trades.size >= limit)) break;
            }
            setState({ trades: newest(), total: count, busy: false, error: '' });
        })().catch(failure => {
            if (signal.aborted) return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setState(old => ({ ...old, busy: false, error: failure.message }));
        });
        return () => controller.abort();
    }, [token, total, limit, attempt, backendReady, onLogout]);
    return {
        ...state,
        complete: state.total !== null && state.trades.length >= state.total,
        retry: useCallback(() => setAttempt(count => count + 1), []),
        loadOlder: useCallback(() => setLimit(size => size + FIRST), []),
    };
}

/** How each trade was started. A filled conditional order names its trade; any other trade was a market order. */
export function useOrigins({ token, total, backendReady }) {
    const [state, setState] = useState({ types: new Map(), complete: false });
    useEffect(() => {
        if (!backendReady || !total) return undefined;
        const controller = new AbortController();
        (async () => {
            const types = new Map();
            let pages = 1;
            for (let page = 0; page < Math.min(pages, 10); page += 1) {
                const result = await conditionalOrdersApi.list(token, { status: 'FILLED', page, size: SIZE }, controller.signal);
                result.items.forEach(order => order.tradeId && types.set(order.tradeId, orderTypes[order.type]));
                pages = result.totalPages;
            }
            if (!controller.signal.aborted) setState({ types, complete: pages <= 10 });
        })().catch(() => { /* This detail is optional. The receipt leaves it out. */ });
        return () => controller.abort();
    }, [token, total, backendReady]);
    return trade => state.types.get(trade.id) ?? (state.complete ? 'Market order' : null);
}
