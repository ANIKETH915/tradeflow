import { useEffect, useState } from 'react';

import { conditionalOrdersApi } from '../services/conditionalOrdersApi.js';

/**
 * Server-side estimates for the given preview requests. Nothing here places an order.
 * `revision` re-runs the estimate when the quote or the account changes.
 */
export function useOrderPreviews(token, bodies, revision, enabled = true) {
    const key = enabled && bodies.length ? JSON.stringify(bodies) : '';
    const [state, setState] = useState({ key: '', previews: null, error: '' });

    useEffect(() => {
        if (!key) return undefined;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const previews = await Promise.all(JSON.parse(key).map(body =>
                    conditionalOrdersApi.preview(token, body, controller.signal)));
                if (!controller.signal.aborted) setState({ key, previews, error: '' });
            } catch (failure) {
                if (!controller.signal.aborted) {
                    setState({ key, previews: null, error: failure.message });
                }
            }
        }, 350);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [token, key, revision]);

    // An estimate for earlier inputs is never shown against the current ones.
    const current = key && state.key === key;
    return {
        previews: current ? state.previews : null,
        error: current ? state.error : '',
        loading: Boolean(key) && !current,
    };
}

/** Problems that would make the server refuse the order. A stale quote only delays a pending one. */
export function blockingIssues(previews) {
    return [...new Set((previews ?? []).flatMap(preview => preview.issues)
        .map(issue => issue.code).filter(code => code !== 'QUOTE_STALE'))];
}
