export const READINESS_FIRST_DELAY_MS = 1_000;
export const READINESS_LONGEST_DELAY_MS = 8_000;
export const READINESS_RECHECK_DELAY_MS = 5_000;
export const READINESS_REQUEST_TIMEOUT_MS = 12_000;
export const READINESS_TOTAL_DEADLINE_MS = 180_000;
export const READINESS_SLOW_AFTER_MS = 60_000;

export const READINESS_MESSAGES = {
    checking: 'Connecting to the simulator…',
    waking: 'Getting your trading workspace ready…',
    database: 'The simulator is running. Waiting for its database…',
    slow: 'This is taking a little longer than usual. Still connecting…',
    ready: 'Ready to use.',
    offline: 'You’re offline. TradeFlow will connect when your internet is back.',
    timeout: 'TradeFlow didn’t respond. Please try again in a moment.',
    databaseDown: 'The simulator can’t reach its database right now. Please try again in a moment.',
};

/** Each wait is longer than the last, and slightly random so that waiting browsers don't all ask at once. */
export function retryDelay(failures, random = Math.random) {
    const wait = Math.min(READINESS_LONGEST_DELAY_MS, READINESS_FIRST_DELAY_MS * 1.6 ** Math.max(0, failures - 1));
    return Math.round(wait * (0.75 + random() / 2));
}

/** True for the server's own "running, but without its database" answer. A host's error page is not one. */
export function saysDatabaseDown(contentType, rawText) {
    if (!contentType.toLowerCase().includes('application/json')) return false;
    try {
        const data = JSON.parse(rawText);
        return data?.application === 'TradeFlow' && data.status === 'DOWN';
    } catch {
        return false;
    }
}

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
    const rawText = await response.text();
    signal?.throwIfAborted();
    if (response.status === 503 && saysDatabaseDown(contentType, rawText)) {
        return { ok: false, reason: 'database' };
    }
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
    random = Math.random,
    online = () => globalThis.navigator?.onLine !== false,
    recheckDelayMs = READINESS_RECHECK_DELAY_MS,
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
    let readyAt = -Infinity;
    let recheckTimer;
    let quickFailures = 0;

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
        if (recheckTimer !== undefined) {
            cancel(recheckTimer);
            recheckTimer = undefined;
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
        const message = reason === 'offline' ? READINESS_MESSAGES.offline
            : reason === 'database' ? READINESS_MESSAGES.databaseDown
                : READINESS_MESSAGES.timeout;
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
        let failures = 0;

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
            if (!online()) {
                finishUnavailable('offline', fromAutomatic);
                return;
            }
            const remaining = Math.max(1, deadline - now());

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
                readyAt = now();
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

            // A host that is waking the server may hold the request, so after a timeout ask again soon.
            if (outcome.reason !== 'timeout') failures++;
            const delay = retryDelay(outcome.reason === 'timeout' ? 1 : failures, random);
            if (deadline - now() <= delay) {
                finishUnavailable(outcome.reason === 'database' ? 'database' : 'timeout', fromAutomatic);
                return;
            }
            const elapsed = now() - startedAt;

            emit({
                status: 'waking',
                ready: false,
                checking: true,
                message: outcome.reason === 'database' ? READINESS_MESSAGES.database
                    : elapsed >= READINESS_SLOW_AFTER_MS ? READINESS_MESSAGES.slow : READINESS_MESSAGES.waking,
                reason: outcome.reason,
                elapsedMs: Math.max(0, Math.round(now() - startedAt)),
                autoRecoveryExhausted: false,
            });

            retryTimer = schedule(() => {
                retryTimer = undefined;
                attempt();
            }, delay);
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
            quickFailures = 0;
            disposed = false;
            runOperation('checking', { fromAutomatic: false });
        },
        /** The connection came back or the page is being looked at again, so a check that gave up starts over. */
        resume() {
            if (!disposed && snapshot.status === 'unavailable') {
                autoRecoveryBlocked = false;
                runOperation('checking', { fromAutomatic: true });
            }
        },
        notifyConnectivityFailure() {
            if (disposed || snapshot.checking) {
                return;
            }
            // The backend has just answered, so perhaps only that one request fails. Every check reloads
            // the page and repeats the request, so the next one waits, and longer each time.
            if (snapshot.ready && now() - readyAt < recheckDelayMs) {
                recheckTimer ??= schedule(() => {
                    recheckTimer = undefined;
                    if (!disposed && snapshot.ready) {
                        runOperation('waking', { fromAutomatic: true });
                    }
                }, recheckDelayMs * 2 ** Math.min(quickFailures++, 4));
                return;
            }
            if (recheckTimer === undefined) {
                quickFailures = 0;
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
