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
        const { side, symbol, quantity, key } = intent;
        const token = session.accessToken;
        try {
            const receipt = lookup
                ? await api.receipt(token, intent, controller.signal)
                : await api.trade(token, side, { symbol, quantity }, key, controller.signal);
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
            setError(failure.message);
        } finally {
            active.current = null;
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    function execute(side, symbol, quantity) {
        if (!backendReady || pending || active.current || stale) return false;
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
            intent = { side, symbol, quantity, key: crypto.randomUUID() };
            localStorage.setItem(storageKey, JSON.stringify(intent));
        } catch {
            setError('Trading requires HTTPS or localhost and writable browser storage.');
            return false;
        }
        setPending(intent);
        resolve(intent, false);
        return true;
    }

    return {
        pending, busy, execute, missing,
        check: () => {
            if (!backendReady) return;
            return resolve(pending, true);
        },
        retry: () => {
            if (backendReady && missing && !stale) return resolve(pending, false);
        },
    };
}
