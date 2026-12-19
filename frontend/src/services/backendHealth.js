export const READINESS_RETRY_DELAY_MS = 5_000;
export const READINESS_REQUEST_TIMEOUT_MS = 12_000;
export const READINESS_TOTAL_DEADLINE_MS = 180_000;

export const READINESS_MESSAGES = {
    checking: 'Connecting...',
    waking: 'Getting things ready. Please wait.',
    ready: 'Ready to use.',
    timeout: 'This is taking longer than expected.',
    unavailable: 'The service is temporarily unavailable. Please try again.',
};

function defaultNow() {
    return typeof globalThis.performance?.now === 'function'
        ? globalThis.performance.now()
        : Date.now();
}

export function isValidReadinessPayload(data) {
    return data !== null
        && typeof data === 'object'
        && !Array.isArray(data)
        && data.application === 'TradeFlow'
        && data.status === 'UP'
        && data.mode === 'PAPER_TRADING'
        && data.apiVersion === 'v1';
}

export function parseReadinessResponse(status, contentType, rawText) {
    if (status !== 200) {
        return { ok: false, reason: 'unavailable' };
    }
    const type = typeof contentType === 'string' ? contentType.toLowerCase() : '';
    if (!type.includes('application/json')) {
        return { ok: false, reason: 'invalid' };
    }
    if (typeof rawText !== 'string') {
        return { ok: false, reason: 'invalid' };
    }
    const trimmed = rawText.trim();
    if (!trimmed || trimmed.startsWith('<')) {
        return { ok: false, reason: 'invalid' };
    }
    try {
        const data = JSON.parse(trimmed);
        return isValidReadinessPayload(data)
            ? { ok: true, reason: null }
            : { ok: false, reason: 'invalid' };
    } catch {
        return { ok: false, reason: 'invalid' };
    }
}

export async function probeReadiness({ apiBase, fetchImpl = globalThis.fetch, signal }) {
    if (typeof fetchImpl !== 'function') {
        return { ok: false, reason: 'unavailable' };
    }
    const response = await fetchImpl(`${apiBase}/status`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
        cache: 'no-store',
        credentials: 'omit',
    });
    const contentType = response.headers?.get?.('content-type') ?? '';
    if (response.status !== 200) {
        return { ok: false, reason: 'unavailable' };
    }
    const rawText = await response.text();
    signal?.throwIfAborted();
    return parseReadinessResponse(response.status, contentType, rawText);
}

/**
 * Bounded, single-flight readiness coordinator with monotonic deadline tracking.
 * Stops completely once ready; never runs continuous health polling.
 */
export function createReadinessService({
    apiBase,
    fetchImpl = (...args) => globalThis.fetch(...args),
    now = defaultNow,
    schedule = (fn, ms) => globalThis.setTimeout(fn, ms),
    cancel = (id) => globalThis.clearTimeout(id),
    retryDelayMs = READINESS_RETRY_DELAY_MS,
    requestTimeoutMs = READINESS_REQUEST_TIMEOUT_MS,
    totalDeadlineMs = READINESS_TOTAL_DEADLINE_MS,
} = {}) {
    const listeners = new Set();
    let operationId = 0;
    let activeController = null;
    let attemptTimer;
    let retryTimer;
    let disposed = false;
    let autoRecoveryBlocked = false;
    let inFlight = 0;
    let maxConcurrent = 0;
    let startedAt = 0;

    let snapshot = Object.freeze({
        status: 'checking',
        ready: false,
        checking: false,
        message: READINESS_MESSAGES.checking,
        reason: null,
        elapsedMs: 0,
        autoRecoveryExhausted: false,
    });

    function emit(next) {
        const unchanged = snapshot.status === next.status
            && snapshot.ready === next.ready
            && snapshot.checking === next.checking
            && snapshot.message === next.message
            && snapshot.reason === next.reason
            && snapshot.autoRecoveryExhausted === next.autoRecoveryExhausted;
        snapshot = Object.freeze(next);
        if (!unchanged) {
            for (const listener of listeners) {
                listener(snapshot);
            }
        }
    }

    function clearTimers() {
        if (attemptTimer !== undefined) {
            cancel(attemptTimer);
            attemptTimer = undefined;
        }
        if (retryTimer !== undefined) {
            cancel(retryTimer);
            retryTimer = undefined;
        }
    }

    function cancelActive(bump = true) {
        if (bump) {
            operationId++;
        }
        clearTimers();
        const controller = activeController;
        activeController = null;
        if (controller && !controller.signal.aborted) {
            controller.abort(new DOMException('Cancelled', 'AbortError'));
        }
    }

    function finishUnavailable(reason, fromAutomatic) {
        autoRecoveryBlocked = fromAutomatic || autoRecoveryBlocked;
        clearTimers();
        activeController = null;
        const message = reason === 'timeout'
            ? READINESS_MESSAGES.timeout
            : READINESS_MESSAGES.unavailable;
        emit({
            status: 'unavailable',
            ready: false,
            checking: false,
            message,
            reason,
            elapsedMs: Math.max(0, Math.round(now() - startedAt)),
            autoRecoveryExhausted: autoRecoveryBlocked,
        });
    }

    function runOperation(initialStatus, { fromAutomatic }) {
        cancelActive(true);
        const opId = operationId;
        disposed = false;
        startedAt = now();
        const deadline = startedAt + totalDeadlineMs;

        emit({
            status: initialStatus,
            ready: false,
            checking: true,
            message: READINESS_MESSAGES[initialStatus],
            reason: null,
            elapsedMs: 0,
            autoRecoveryExhausted: false,
        });

        async function attempt() {
            if (disposed || opId !== operationId) {
                return;
            }
            const remaining = deadline - now();
            if (remaining <= 0) {
                finishUnavailable('timeout', fromAutomatic);
                return;
            }

            const timeoutMs = Math.min(requestTimeoutMs, remaining);
            const controller = new AbortController();
            activeController = controller;
            attemptTimer = schedule(() => {
                attemptTimer = undefined;
                if (activeController === controller && !controller.signal.aborted) {
                    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
                }
            }, timeoutMs);

            let outcome = { ok: false, reason: 'unavailable' };
            inFlight++;
            if (inFlight > maxConcurrent) {
                maxConcurrent = inFlight;
            }

            try {
                outcome = await probeReadiness({
                    apiBase,
                    fetchImpl,
                    signal: controller.signal,
                });
            } catch {
                if (controller.signal.reason?.name === 'TimeoutError') {
                    outcome = { ok: false, reason: 'timeout' };
                } else if (controller.signal.aborted) {
                    return;
                } else {
                    outcome = { ok: false, reason: 'unavailable' };
                }
            } finally {
                inFlight = Math.max(0, inFlight - 1);
                if (attemptTimer !== undefined) {
                    cancel(attemptTimer);
                    attemptTimer = undefined;
                }
                if (activeController === controller) {
                    activeController = null;
                }
            }

            if (disposed || opId !== operationId) {
                return;
            }

            if (outcome.ok) {
                autoRecoveryBlocked = false;
                clearTimers();
                emit({
                    status: 'ready',
                    ready: true,
                    checking: false,
                    message: READINESS_MESSAGES.ready,
                    reason: null,
                    elapsedMs: Math.max(0, Math.round(now() - startedAt)),
                    autoRecoveryExhausted: false,
                });
                return;
            }

            const remainingAfter = deadline - now();
            if (remainingAfter <= 0 || remainingAfter <= retryDelayMs) {
                finishUnavailable('timeout', fromAutomatic);
                return;
            }

            emit({
                status: 'waking',
                ready: false,
                checking: true,
                message: READINESS_MESSAGES.waking,
                reason: outcome.reason,
                elapsedMs: Math.max(0, Math.round(now() - startedAt)),
                autoRecoveryExhausted: false,
            });

            retryTimer = schedule(() => {
                retryTimer = undefined;
                attempt();
            }, retryDelayMs);
        }

        attempt();
    }

    return {
        getSnapshot: () => snapshot,
        getStats: () => ({ inFlight, maxConcurrent }),
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        start() {
            if (snapshot.ready || snapshot.checking || autoRecoveryBlocked) {
                return;
            }
            disposed = false;
            runOperation('checking', { fromAutomatic: true });
        },
        retry() {
            autoRecoveryBlocked = false;
            disposed = false;
            runOperation('checking', { fromAutomatic: false });
        },
        notifyConnectivityFailure() {
            if (disposed || snapshot.checking) {
                return;
            }
            if (snapshot.status === 'unavailable' && autoRecoveryBlocked) {
                return;
            }
            runOperation('waking', { fromAutomatic: true });
        },
        stop() {
            disposed = true;
            cancelActive(true);
        },
    };
}
