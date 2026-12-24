import { useEffect, useRef, useState } from 'react';
import { api, isUncertain } from '../services/api.js';
import { validIntent } from '../services/responses.js';
import { inr } from '../utils/format.js';

function loadIntent(storageKey) {
    try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return null;
        const intent = JSON.parse(raw);
        return validIntent(intent) ? intent : { unavailable: true };
    } catch {
        return { unavailable: true };
    }
}

export default function useMarketOrder({
    session, refresh, readLock, stale, backendReady = true, onLogout, setError, setMessage,
}) {
    // Persist only the intended order, never credentials or a bearer token.
    const storageKey = `tradeflow.pending.${session.trader.id}`;
    const [pending, setPending] = useState(() => loadIntent(storageKey));
    const [missing, setMissing] = useState(false);
    const [busy, setBusy] = useState(false);
    // The last review the server refused because the price had moved.
    const [repriced, setRepriced] = useState(null);
    const active = useRef(null);

    useEffect(() => {
        function sync(event) {
            if (event.key === storageKey && !active.current) {
                setPending(loadIntent(storageKey));
                setMissing(false);
            }
        }
        window.addEventListener('storage', sync);
        return () => {
            window.removeEventListener('storage', sync);
            active.current?.abort();
        };
    }, [storageKey]);

    function clear(intent) {
        if (loadIntent(storageKey)?.key === intent.key) localStorage.removeItem(storageKey);
        setPending(loadIntent(storageKey));
        setMissing(false);
    }

    async function resolve(intent, lookup) {
        if (!backendReady || active.current || readLock.current || !validIntent(intent)) return;
        const controller = new AbortController();
        active.current = controller;
        setBusy(true);
        setError('');
        setMessage('');
        setMissing(false);
        const { side, symbol, quantity, expectedPrice, key } = intent;
        const token = session.accessToken;
        try {
            const receipt = lookup
                ? await api.receipt(token, intent, controller.signal)
                : await api.trade(token, side, { symbol, quantity, expectedPrice }, key, controller.signal);
            if (controller.signal.aborted) return;
            clear(intent);
            const fill = receipt.trade;
            const sideLabel = fill.side === 'BUY' ? 'Buy' : 'Sell';
            setMessage(
                `${sideLabel} filled: ${quantity} ${symbol} at ${inr(fill.unitPrice)} per share.`
            );
            await refresh();
        } catch (failure) {
            if (controller.signal.aborted) return;
            if (failure.status === 401) {
                onLogout('Sign in again to check your pending trade.');
                return;
            }
            if (lookup && failure.status === 404) {
                setMissing(true);
                return;
            }
            // A rejected retry alone cannot settle an earlier ambiguous submission.
            const rejected = [400, 404, 409].includes(failure.status);
            if (!lookup && !isUncertain(failure) && (!pending || rejected)) {
                clear(intent);
            }
            if (failure.code === 'QUOTE_CHANGED') {
                // Nothing was traded. Load the new quote; only the trader can confirm it.
                setRepriced({ side, symbol, quantity, price: expectedPrice, quotedAt: intent.quotedAt });
                await refresh();
                if (controller.signal.aborted) return;
                setError(`Your ${symbol} order was not placed because the price changed.`);
                return;
            }
            setError(failure.message);
        } finally {
            active.current = null;
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    /** Submit a reviewed order. It fills at the reviewed price or not at all. */
    function execute({ side, symbol, quantity, price, quotedAt }) {
        if (!(price > 0) || !backendReady || pending || active.current || stale) return false;
        if (readLock.current) {
            setError('Refreshing account quotes — please confirm your order again.');
            return false;
        }
        const existing = loadIntent(storageKey);
        if (existing) {
            setPending(existing);
            return false;
        }
        let intent;
        try {
            intent = {
                side, symbol, quantity, expectedPrice: price, quotedAt, key: crypto.randomUUID(),
            };
            localStorage.setItem(storageKey, JSON.stringify(intent));
        } catch {
            setError('Trading requires HTTPS or localhost and writable browser storage.');
            return false;
        }
        setRepriced(null);
        setPending(intent);
        resolve(intent, false);
        return true;
    }

    return {
        pending, busy, execute, missing, repriced,
        dismissRepriced: () => {
            if (!repriced) return;
            setRepriced(null);
            setError('');
        },
        check: () => {
            if (!backendReady) return;
            return resolve(pending, true);
        },
        retry: () => {
            if (!backendReady || !missing || stale) return;
            if (pending.expectedPrice === undefined) {
                // Saved before price protection: resending it could fill at any price.
                clear(pending);
                setMessage('The unverified order was not found. Review it again to place it.');
                return;
            }
            return resolve(pending, false);
        },
    };
}
