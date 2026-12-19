import { useEffect, useRef, useState } from 'react';

import { createMarketConnection, marketSocketUrl } from '../services/marketConnection.js';

export default function useMarketStream(onUpdate, { enabled = true } = {}) {
    const callback = useRef(onUpdate);
    const [status, setStatus] = useState(enabled ? 'connecting' : 'polling');

    useEffect(() => {
        callback.current = onUpdate;
    }, [onUpdate]);

    useEffect(() => {
        if (!enabled) {
            setStatus('polling');
            return undefined;
        }

        const refresh = () => {
            if (!document.hidden) {
                callback.current();
            }
        };

        // REST is the recovery path for missed messages, unsupported hosting and sleep/resume.
        const poll = window.setInterval(refresh, 60000);
        const onVisible = () => refresh();
        document.addEventListener('visibilitychange', onVisible);
        let stop = () => {};

        if (typeof WebSocket === 'function') {
            try {
                const url = marketSocketUrl({
                    development: import.meta.env.DEV,
                    configuredUrl: import.meta.env.VITE_MARKET_SOCKET_URL,
                    location: window.location,
                });
                stop = createMarketConnection({
                    openSocket: () => new WebSocket(url),
                    onUpdate: refresh,
                    onStatus: setStatus,
                });
            } catch {
                setStatus('polling');
            }
        } else {
            setStatus('polling');
        }

        return () => {
            stop();
            window.clearInterval(poll);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [enabled]);

    return status;
}
