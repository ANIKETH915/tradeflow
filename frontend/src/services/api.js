import { matchesReceipt, validResponse } from './responses.js';

export const SAFE_ERROR_MESSAGES = {
    badRequest: 'Please check the information you entered.',
    invalidCredentials: 'Invalid email or password.',
    sessionExpired: 'Your session expired. Please sign in again.',
    forbidden: "You don't have permission to perform this action.",
    notFound: 'The requested information could not be found.',
    methodNotAllowed: 'This action is not supported.',
    conflict: 'This action conflicts with the current account state. Please refresh and try again.',
    payloadTooLarge: 'The information submitted is too large.',
    unsupportedMediaType: 'This request format is not supported.',
    rateLimited: 'Too many requests. Please try again shortly.',
    serverError: 'Something went wrong. Please try again.',
    unavailable: 'The service is temporarily unavailable. Please try again.',
    network: 'Unable to connect. Please check your internet connection.',
    timeout: 'This is taking longer than expected.',
    unexpectedResponse: 'Unable to complete your request. Please try again.',
};

// One message for each stable `code` in the backend's TradeRejectedException. The server's own
// `message` and `detail` are never shown.
export const REJECTION_MESSAGES = {
    INSUFFICIENT_CASH: 'Not enough available cash. Cash held for pending orders cannot be used again.',
    INSUFFICIENT_SHARES: 'Not enough available shares. Shares held for pending orders cannot be sold again.',
    QUOTE_STALE: 'The simulated quote is out of date. Wait for the next update and try again.',
    QUOTE_CHANGED: 'The price has changed since your review. Please review the updated amount before confirming.',
    AMOUNT_LIMIT: 'This order is larger than the account limit.',
    HOLDING_LIMIT: 'This order would take the holding above the account limit.',
    CASH_LIMIT: 'This order would take your cash above the account limit.',
    ORDER_NOT_PENDING: 'This order is no longer pending, so it cannot be changed.',
    INVALID_EXIT_PRICES: 'The stop price must be below the current quote and the take-profit price above it.',
    INVALID_PRICE_STEP: 'This stock’s price moves in fixed steps, and your price falls between two of them. Please adjust it.',
    LINKED_ORDER: 'Both orders in an exit plan must keep the same quantity and expiry. Cancel the plan to change them.',
};

export function rejectionMessage(code) {
    return Object.hasOwn(REJECTION_MESSAGES, code) ? REJECTION_MESSAGES[code] : null;
}

// Explicit allowlist of safe business validation strings emitted by TradeFlow backend handlers.
// Unknown server messages are never surfaced directly to users.
const TRUSTED_BUSINESS_MESSAGES = new Map([
    ['Invalid credentials', SAFE_ERROR_MESSAGES.invalidCredentials],
    ['Password exceeds 72 UTF-8 bytes', 'Password must be at most 72 UTF-8 bytes.'],
    [
        'Account could not be created due to a data conflict',
        'Unable to complete registration. Please check your details and try again.',
    ],
    ['Invalid trade request', 'Invalid trade request'],
    ['Request ID already used for a different trade', 'Request ID already used for a different trade'],
    ['Unknown stock symbol', 'Selected stock is not available.'],
    ['Stock not found', 'Selected stock is not available.'],
    ['Trade amount exceeds account limits', 'Trade amount exceeds account limits'],
    ['Insufficient virtual cash', 'Insufficient virtual cash'],
    ['Holding exceeds account limits', 'Holding exceeds account limits'],
    ['Insufficient shares', 'Insufficient shares'],
    ['Cash balance exceeds account limits', 'Cash balance exceeds account limits'],
    ['Receipt not found', 'Trade receipt not found.'],
    ['Invalid pagination', 'Invalid page requested.'],
    ['Request ID already used for a different order', 'Request ID already used for a different order'],
    ['Pending order limit reached (50)', 'Pending order limit reached (50)'],
    ['Order not found', 'Order not found'],
    ['Only pending orders can be cancelled', 'Only pending orders can be cancelled'],
    ['Invalid order fields', 'Please check your order details.'],
    ['Quantity must be a whole number', 'Quantity must be a whole number'],
    ['Invalid quantity or target price', 'Invalid quantity or target price'],
    ['Invalid order status', 'Selected order status is not valid.'],
    ['Limit price must not be above the stop price', 'Limit price must not be above the stop price'],
    [
        'Trailing distance must be between 0.10 and 50.00 percent',
        'Trailing distance must be between 0.10 and 50.00 percent',
    ],
    ['Expiry must be in the future and within 90 days', 'Expiry must be in the future and within 90 days'],
    [
        'The stop was already reached; only the limit price can change',
        'The stop was already reached. Its price can no longer change.',
    ],
    ['Invalid conditional order type', 'Invalid conditional order type'],
    ['Watchlist limit reached', 'Watchlist limit reached'],
    ['Alert details are required', 'Alert details are required'],
    ['Direction must be ABOVE or BELOW', 'Direction must be ABOVE or BELOW'],
    ['Price alert limit reached', 'Price alert limit reached'],
    ['Triggered alert not found', 'Triggered alert not found'],
    ['Invalid stock symbol', 'Invalid stock symbol'],
    [
        'Target must be positive, with at most two decimal places',
        'Target must be positive, with at most two decimal places',
    ],
    ['Invalid range', 'Selected timeframe is not valid.'],
    ['Invalid interval', 'Selected candle interval is not valid.'],
    ['Invalid report', 'Selected report type is not valid.'],
    ['Invalid backtest range', 'Selected backtest timeframe is not valid.'],
    ['Invalid strategy or capital', 'Please choose a valid strategy and capital amount.'],
    ['Too many samples; choose 1D', 'There are too many recorded prices in this period to test. Choose the past 24 hours.'],
    ['Too many requests. Try again in a minute.', SAFE_ERROR_MESSAGES.rateLimited],
    ['JSON request too large', SAFE_ERROR_MESSAGES.payloadTooLarge],
]);

export class ApiError extends Error {
    constructor(message, status = 0, kind = 'error', code = null) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.kind = kind;
        this.code = code;
    }
}

export function isUncertain(error) {
    return !error.status || error.status >= 500 || error.status === 408
        || (error.status >= 200 && error.status < 300);
}

export function isConnectivityFailure(error) {
    if (!error || error.name === 'AbortError') return false;
    return error.status === 0 || error.status === 408
        || error.status === 502 || error.status === 503 || error.status === 504;
}

export function classifyHttpError(status, rawMessage, path = '', code = null) {
    if (status === 401) {
        return {
            kind: 'auth',
            message: path === '/auth/login'
                ? SAFE_ERROR_MESSAGES.invalidCredentials
                : SAFE_ERROR_MESSAGES.sessionExpired,
        };
    }
    const rejection = status === 409 ? rejectionMessage(code) : null;
    if (rejection) return { kind: 'conflict', message: rejection, code };
    if (typeof rawMessage === 'string') {
        const trusted = TRUSTED_BUSINESS_MESSAGES.get(rawMessage.trim());
        if (trusted) {
            const kind = status === 409 ? 'conflict'
                : status === 404 ? 'not_found'
                    : status === 413 ? 'payload_too_large'
                        : status === 429 ? 'rate_limit'
                            : 'validation';
            return { kind, message: trusted };
        }
    }
    if (status === 400) return { kind: 'validation', message: SAFE_ERROR_MESSAGES.badRequest };
    if (status === 403) return { kind: 'forbidden', message: SAFE_ERROR_MESSAGES.forbidden };
    if (status === 404) return { kind: 'not_found', message: SAFE_ERROR_MESSAGES.notFound };
    if (status === 405) return { kind: 'validation', message: SAFE_ERROR_MESSAGES.methodNotAllowed };
    if (status === 408) return { kind: 'timeout', message: SAFE_ERROR_MESSAGES.timeout };
    if (status === 409) return { kind: 'conflict', message: SAFE_ERROR_MESSAGES.conflict };
    if (status === 413) return { kind: 'payload_too_large', message: SAFE_ERROR_MESSAGES.payloadTooLarge };
    if (status === 415) return { kind: 'validation', message: SAFE_ERROR_MESSAGES.unsupportedMediaType };
    if (status === 429) return { kind: 'rate_limit', message: SAFE_ERROR_MESSAGES.rateLimited };
    if (status === 502 || status === 503 || status === 504) {
        return { kind: 'service_unavailable', message: SAFE_ERROR_MESSAGES.unavailable };
    }
    if (status >= 500) return { kind: 'server', message: SAFE_ERROR_MESSAGES.serverError };
    return { kind: 'unexpected_response', message: SAFE_ERROR_MESSAGES.unexpectedResponse };
}

let connectivityFailureListener = null;

export function setConnectivityFailureListener(listener) {
    connectivityFailureListener = typeof listener === 'function' ? listener : null;
}

function notifyConnectivity(path, error) {
    if (path !== '/status' && isConnectivityFailure(error)) {
        connectivityFailureListener?.(error);
    }
}

function deadline(setting, fallback) {
    const ms = Number(setting);
    return Number.isInteger(ms) && ms > 0 && ms <= 120_000 ? ms : fallback;
}

const ordinary = deadline(import.meta.env?.VITE_API_TIMEOUT_MS, 10_000);
const research = deadline(import.meta.env?.VITE_RESEARCH_TIMEOUT_MS, 30_000);
// Checking a password is slow on purpose, and slower still on a small server that has only just started.
const account = Math.max(ordinary, 30_000);

export function resolveApiBase(configured = import.meta.env?.VITE_API_BASE_URL) {
    const trimmed = typeof configured === 'string' ? configured.trim().replace(/\/+$/, '') : '';
    if (!trimmed) return '/api/v1';
    try {
        const parsed = new URL(trimmed);
        const loopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && loopback)) {
            const basePath = parsed.pathname === '/' ? '' : parsed.pathname;
            return `${parsed.origin}${basePath}/api/v1`;
        }
    } catch {
        // Fall through to reject invalid or insecure configured base URLs
    }
    return '/api/v1';
}

const API_BASE = resolveApiBase();

export async function request(path, {
    token, body, method = 'GET', signal, requestKey, intent, csv = false, csvMeta = false,
    timeout = path.startsWith('/research/') ? research : ordinary,
} = {}) {
    const headers = { Accept: csv || csvMeta ? 'text/csv' : 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    if (requestKey) headers['Idempotency-Key'] = requestKey;

    signal?.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => controller.abort(
        new DOMException('Request timed out', 'TimeoutError')
    ), timeout);

    try {
        const response = await fetch(`${API_BASE}${path}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
            cache: 'no-store',
            credentials: 'omit',
        });
        if ((csv || csvMeta) && response.ok) {
            if (!response.headers.get('content-type')?.includes('text/csv')) {
                throw new ApiError(
                    SAFE_ERROR_MESSAGES.unexpectedResponse,
                    response.status,
                    'unexpected_response'
                );
            }
            const blob = await response.blob();
            if (csvMeta) {
                return {
                    blob,
                    truncated:
                        response.headers.get('X-TradeFlow-Truncated')?.toLowerCase() === 'true',
                };
            }
            return blob;
        }

        const data = await response.json().catch(() => null);
        controller.signal.throwIfAborted();
        if (!response.ok) {
            const classified = classifyHttpError(response.status, data?.message, path, data?.code);
            const apiError = new ApiError(
                classified.message, response.status, classified.kind, classified.code
            );
            notifyConnectivity(path, apiError);
            throw apiError;
        }
        if (!validResponse(path, method, data, body) || (intent && !matchesReceipt(data, intent))) {
            throw new ApiError(
                SAFE_ERROR_MESSAGES.unexpectedResponse,
                response.status,
                'unexpected_response'
            );
        }
        return data;
    } catch (error) {
        if (controller.signal.reason?.name === 'TimeoutError') {
            const timeoutError = new ApiError(SAFE_ERROR_MESSAGES.timeout, 408, 'timeout');
            notifyConnectivity(path, timeoutError);
            throw timeoutError;
        }
        if (controller.signal.aborted) throw controller.signal.reason;
        if (error instanceof ApiError || error.name === 'AbortError') throw error;
        const networkError = new ApiError(SAFE_ERROR_MESSAGES.network, 0, 'network');
        notifyConnectivity(path, networkError);
        throw networkError;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
    }
}

export const api = {
    market: signal => request('/market/stocks', { signal }),
    status: signal => request('/status', { signal }),
    register: body => request('/auth/register', { method: 'POST', body, timeout: account }),
    login: body => request('/auth/login', { method: 'POST', body, timeout: account }),
    me: (token, signal) => request('/auth/me', { token, signal }),
    portfolio: (token, signal) => request('/portfolio', { token, signal }),
    history: (token, page = 0, signal) =>
        request(`/trades?page=${page}&size=20`, { token, signal }),
    receipt: (token, intent, signal) =>
        request(`/trades/receipts/${intent.key}`, { token, signal, intent }),
    trade: (token, side, body, requestKey, signal) => {
        if (!['buy', 'sell'].includes(side)) throw new Error('Invalid trade side');
        return request(`/trades/${side}`, {
            token, method: 'POST', body, requestKey, signal, intent: { ...body, side },
        });
    },
};
