import { useCallback, useEffect, useRef, useState } from 'react';
import { watchlistApi } from '../services/watchlistApi.js';

export default function useWatchlist(token, stocks, onLogout, backendReady = true) {
    const [snapshot, setSnapshot] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const sequence = useRef(0);
    const hasSnapshot = useRef(false);
    const manualRevision = useRef(0);

    useEffect(() => {
        hasSnapshot.current = false;
        setSnapshot(null);
        setError('');
        setRefreshing(false);
        setLoading(true);
    }, [token]);

    useEffect(() => {
        if (!backendReady) {
            setRefreshing(false);
            if (!hasSnapshot.current) {
                setLoading(false);
            }
            return undefined;
        }
        const version = ++sequence.current;
        const controller = new AbortController();
        const isInitial = !hasSnapshot.current;
        const isManual = revision !== manualRevision.current;
        manualRevision.current = revision;

        if (isInitial) {
            setLoading(true);
        } else if (isManual) {
            setRefreshing(true);
        }

        watchlistApi
            .list(token, controller.signal)
            .then((data) => {
                if (!controller.signal.aborted && version === sequence.current) {
                    hasSnapshot.current = true;
                    setSnapshot(data);
                    setError('');
                }
            })
            .catch((failure) => {
                if (controller.signal.aborted || version !== sequence.current) return;
                if (failure.status === 401 && onLogout) {
                    onLogout('Your session expired. Please sign in again.');
                    return;
                }
                if (isInitial || isManual || !hasSnapshot.current) {
                    setError(failure.message);
                }
            })
            .finally(() => {
                if (!controller.signal.aborted && version === sequence.current) {
                    setLoading(false);
                    setRefreshing(false);
                }
            });

        return () => controller.abort();
    }, [token, stocks, revision, onLogout, backendReady]);

    const reload = useCallback(() => {
        if (backendReady) {
            setRevision((value) => value + 1);
        }
    }, [backendReady]);

    return {
        snapshot,
        loading,
        refreshing,
        error,
        reload,
    };
}
