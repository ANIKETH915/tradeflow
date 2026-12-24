import { useEffect, useMemo, useRef, useState } from 'react';

import { getRecordedPrices, getRisk, runBacktest } from '../services/researchApi.js';
import { eventsOf, holdingsOf, indicatorsOf, pausesOf, progressOf, readPrices, sameWindow, STRATEGIES, testedPrices } from '../utils/replay.js';

const EXPIRED = 'Your session expired. Please sign in again.';

/**
 * Tests every strategy on one stock, period and amount. Nothing is requested again when the strategy on screen changes.
 * The simulator allows 12 tests a minute, so one run uses three of them and a second click while it works does nothing.
 */
export function useBacktest({ token, onLogout }) {
    const [state, setState] = useState({ run: null, busy: false, error: '' });
    const active = useRef(null);
    useEffect(() => () => {
        active.current?.abort();
        active.current = null;
    }, [token]);

    async function start(config) {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setState(old => ({ ...old, busy: true, error: '' }));
        const { symbol, range, capital } = config;
        const load = () => Promise.all([
            getRecordedPrices(symbol, range, controller.signal),
            ...STRATEGIES.map(({ key }) => runBacktest(token, { symbol, range, strategy: key, capital }, controller.signal)
                .then(data => ({ data }), failure => {
                    if (failure.status === 401 || failure.name === 'AbortError') throw failure;
                    return { error: failure.message };
                })),
        ]);
        const dataOf = tests => tests.map(test => test.data);
        try {
            let [recorded, ...tests] = await load();
            // A price recorded between two requests moves one test's window, so ask once more for a fair comparison.
            if (!sameWindow(dataOf(tests))) [recorded, ...tests] = await load();
            if (active.current !== controller) return;
            if (tests.every(test => test.error)) setState(old => ({ ...old, busy: false, error: tests[0].error }));
            else {
                setState({
                    busy: false, error: '',
                    run: { id: Date.now(), config, prices: testedPrices(readPrices(recorded.points), dataOf(tests)), fair: sameWindow(dataOf(tests)), tests: Object.fromEntries(STRATEGIES.map(({ key }, index) => [key, tests[index]])) },
                });
            }
        } catch (failure) {
            if (active.current !== controller || failure.name === 'AbortError') return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setState(old => ({ ...old, busy: false, error: failure.message }));
        } finally {
            if (active.current === controller) active.current = null;
        }
    }
    return { ...state, start };
}

/** Recorded prices to look at before the first test. */
export function usePricePreview({ symbol, range, wanted, backendReady }) {
    const [state, setState] = useState({ key: '', prices: null, error: '' });
    const [attempt, setAttempt] = useState(0);
    const key = `${symbol}:${range}`;
    useEffect(() => {
        if (!wanted || !backendReady || !symbol) return undefined;
        const controller = new AbortController();
        getRecordedPrices(symbol, range, controller.signal).then(data => {
            if (!controller.signal.aborted) setState({ key, prices: readPrices(data.points), error: '' });
        }).catch(failure => {
            if (!controller.signal.aborted) setState({ key, prices: null, error: failure.message });
        });
        return () => controller.abort();
    }, [symbol, range, key, wanted, backendReady, attempt]);
    const current = state.key === key;
    return { prices: current ? state.prices : null, error: current ? state.error : '', retry: () => setAttempt(count => count + 1) };
}

/** Everything replay needs, worked out once for each set of prices. */
export function useStudy(prices, tests) {
    return useMemo(() => {
        if (!prices) return null;
        const indicators = indicatorsOf(prices);
        return {
            prices, indicators, pauses: pausesOf(prices),
            results: Object.fromEntries(STRATEGIES.map(({ key }) => {
                const { data, error } = tests?.[key] ?? {};
                const events = eventsOf(key, prices, indicators, data);
                return [key, { data, error, events, holdings: holdingsOf(events, prices.length), progress: progressOf(data, prices) }];
            })),
        };
    }, [prices, tests]);
}

export function useRisk({ token, range, backendReady, onLogout }) {
    const [state, setState] = useState({ risk: null, busy: true, error: '' });
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!backendReady) {
            setState(old => ({ ...old, busy: false }));
            return undefined;
        }
        const controller = new AbortController();
        setState(old => ({ ...old, busy: true, error: '' }));
        getRisk(token, range, controller.signal).then(risk => {
            if (!controller.signal.aborted) setState({ risk, busy: false, error: '' });
        }).catch(failure => {
            if (controller.signal.aborted) return;
            if (failure.status === 401) onLogout(EXPIRED);
            else setState(old => ({ ...old, busy: false, error: failure.message }));
        });
        return () => controller.abort();
    }, [token, range, attempt, backendReady, onLogout]);
    return { ...state, refresh: () => setAttempt(count => count + 1) };
}
