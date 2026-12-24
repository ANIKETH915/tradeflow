import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { resolveApiBase, setConnectivityFailureListener } from '../services/api.js';
import { createReadinessService, READINESS_MESSAGES } from '../services/backendHealth.js';

const FALLBACK_CONTEXT = Object.freeze({
    status: 'ready',
    ready: true,
    checking: false,
    message: READINESS_MESSAGES.ready,
    reason: null,
    autoRecoveryExhausted: false,
    retry: () => {},
    notifyConnectivityFailure: () => {},
});

const BackendReadinessContext = createContext(FALLBACK_CONTEXT);

export function BackendReadinessProvider({ children, service: injectedService }) {
    const serviceRef = useRef(injectedService ?? null);
    if (!serviceRef.current) {
        serviceRef.current = createReadinessService({ apiBase: resolveApiBase() });
    }

    const [state, setState] = useState(() => serviceRef.current.getSnapshot());
    const pendingStopRef = useRef(false);

    useEffect(() => {
        const service = serviceRef.current;
        pendingStopRef.current = false;
        const unsubscribe = service.subscribe(setState);
        setState(service.getSnapshot());
        setConnectivityFailureListener(() => service.notifyConnectivityFailure());
        service.start();
        const resume = () => { if (document.visibilityState === 'visible') service.resume(); };
        window.addEventListener('online', resume);
        document.addEventListener('visibilitychange', resume);

        return () => {
            unsubscribe();
            window.removeEventListener('online', resume);
            document.removeEventListener('visibilitychange', resume);
            pendingStopRef.current = true;
            queueMicrotask(() => {
                // Survives React StrictMode setup -> cleanup -> setup in the same tick
                // while cancelling immediately on a genuine unmount.
                if (pendingStopRef.current) {
                    setConnectivityFailureListener(null);
                    service.stop();
                }
            });
        };
    }, []);

    const retry = useCallback(() => {
        serviceRef.current?.retry();
    }, []);

    const notifyConnectivityFailure = useCallback(() => {
        serviceRef.current?.notifyConnectivityFailure();
    }, []);

    const value = useMemo(
        () => ({
            status: state.status,
            ready: state.ready,
            checking: state.checking,
            message: state.message,
            reason: state.reason,
            autoRecoveryExhausted: state.autoRecoveryExhausted,
            retry,
            notifyConnectivityFailure,
        }),
        [state, retry, notifyConnectivityFailure]
    );

    return (
        <BackendReadinessContext.Provider value={value}>
            {children}
        </BackendReadinessContext.Provider>
    );
}

export function useBackendReadiness() {
    return useContext(BackendReadinessContext);
}
