import { rejectionMessage, request } from './api.js';
import { inr, parsePaise, validateQuantity } from '../utils/format.js';

export const orderTypes = {
    LIMIT_BUY: 'Limit buy',
    LIMIT_SELL: 'Limit sell',
    STOP_LOSS: 'Stop-loss sell',
    STOP_LIMIT: 'Stop-limit sell',
    TRAILING_STOP: 'Trailing stop sell',
};

/** What the form can place: every order type, plus a linked pair of sell orders. */
export const orderChoices = { ...orderTypes, EXIT_PLAN: 'Exit plan' };

export const emptyOrderForm = {
    quantity: '1', limitPrice: '', stopPrice: '', takeProfitPrice: '',
    trailMode: 'percent', trailValue: '', timeInForce: 'GTC', expiresAt: '',
};

const LONGEST_LIFE_MS = 90 * 24 * 60 * 60 * 1000;
const PRICE_ERROR = 'Enter positive prices with at most two decimals.';

const cleanPrice = value => {
    const price = String(value ?? '').trim();
    return /^\d{1,17}(\.\d{1,2})?$/.test(price) && /[1-9]/.test(price) ? price : null;
};

function trailTerms({ trailMode, trailValue }) {
    const value = cleanPrice(trailValue);
    if (trailMode === 'amount') {
        return value ? { trailAmount: value } : { error: PRICE_ERROR };
    }
    const hundredths = value === null ? null : parsePaise(value);
    if (hundredths === null || hundredths < 10n || hundredths > 5000n) {
        return { error: 'Trailing distance must be between 0.10 and 50.00 percent.' };
    }
    return { trailPercent: value };
}

function expiryTerms({ timeInForce, expiresAt }, now) {
    if (timeInForce !== 'GTD') return { timeInForce };
    // A datetime-local value has no zone, so it is read as the trader's local time.
    const time = Date.parse(expiresAt);
    if (!Number.isFinite(time) || time <= now || time > now + LONGEST_LIFE_MS) {
        return { error: 'Expiry must be in the future and within 90 days.' };
    }
    return { timeInForce, expiresAt: new Date(time).toISOString() };
}

/** Price fields for one order type, or `{ error }`. */
function priceTerms(type, form) {
    if (type === 'TRAILING_STOP') return trailTerms(form);
    const names = {
        LIMIT_BUY: ['limitPrice'], LIMIT_SELL: ['limitPrice'], STOP_LOSS: ['stopPrice'],
        STOP_LIMIT: ['stopPrice', 'limitPrice'], EXIT_PLAN: ['takeProfitPrice', 'stopPrice'],
    }[type];
    const terms = Object.fromEntries(names.map(name => [name, cleanPrice(form[name])]));
    if (Object.values(terms).includes(null)) return { error: PRICE_ERROR };
    if (type === 'STOP_LIMIT' && parsePaise(terms.limitPrice) > parsePaise(terms.stopPrice)) {
        return { error: 'Limit price must not be above the stop price.' };
    }
    if (type === 'EXIT_PLAN' && parsePaise(terms.stopPrice) >= parsePaise(terms.takeProfitPrice)) {
        return { error: 'Stop price must be below the take-profit price.' };
    }
    return terms;
}

/** Build a request from the form: `{ type, body }` when valid, otherwise `{ error }`. */
export function buildOrder(id, symbol, type, form, now = Date.now()) {
    if (!id || !/^[A-Z0-9.\-]{1,16}$/.test(symbol) || !Object.hasOwn(orderChoices, type)) {
        return { error: 'Choose a stock and an order type.' };
    }
    if (!validateQuantity(form.quantity)) {
        return { error: 'Enter a whole number of shares from 1 to 1,000,000.' };
    }
    const prices = priceTerms(type, form);
    if (prices.error) return prices;
    const expiry = expiryTerms(form, now);
    if (expiry.error) return expiry;
    const body = { id, symbol, quantity: Number(form.quantity), ...prices, ...expiry };
    return { type, body: type === 'EXIT_PLAN' ? body : { ...body, type } };
}

/** Preview requests for the form: one for an order, one per leg for an exit plan, none if invalid. */
export function buildPreviews(symbol, type, form) {
    if (!symbol || !validateQuantity(form.quantity)) return [];
    const prices = priceTerms(type, form);
    if (prices.error) return [];
    const shared = { symbol, quantity: Number(form.quantity) };
    return type === 'EXIT_PLAN'
        ? [
              { ...shared, type: 'LIMIT_SELL', limitPrice: prices.takeProfitPrice },
              { ...shared, type: 'STOP_LOSS', stopPrice: prices.stopPrice },
          ]
        : [{ ...shared, type, ...prices }];
}

export function orderToForm(order) {
    return {
        ...emptyOrderForm,
        quantity: String(order.quantity),
        limitPrice: String(order.limitPrice ?? ''),
        stopPrice: String(order.stopPrice ?? ''),
        trailMode: order.trailAmount == null ? 'percent' : 'amount',
        trailValue: String(order.trailAmount ?? order.trailPercent ?? ''),
        timeInForce: 'KEEP',
    };
}

/** Only the terms that differ from the order, because the server keeps every omitted one. */
export function buildChange(order, form, now = Date.now()) {
    if (!validateQuantity(form.quantity)) {
        return { error: 'Enter a whole number of shares from 1 to 1,000,000.' };
    }
    const prices = priceTerms(order.type, form);
    if (prices.error) return prices;
    const change = Object.fromEntries(Object.entries(prices)
        .filter(([name, value]) => parsePaise(value) !== parsePaise(order[name])));
    if (Number(form.quantity) !== order.quantity) change.quantity = Number(form.quantity);
    if (form.timeInForce !== 'KEEP') {
        const expiry = expiryTerms(form, now);
        if (expiry.error) return expiry;
        Object.assign(change, expiry);
    }
    return Object.keys(change).length ? { change } : { error: 'Nothing has changed yet.' };
}

/** The price an order waits for, and any second term. */
export function describePrices(order) {
    if (order.type === 'TRAILING_STOP') {
        const distance = order.trailAmount == null
            ? `${Number(order.trailPercent).toFixed(2)}%` : inr(order.trailAmount);
        return [`Stop ${inr(order.targetPrice)}`, `Trails by ${distance}`];
    }
    if (order.type === 'STOP_LIMIT') {
        return [
            `Stop ${inr(order.stopPrice)}`,
            `Limit ${inr(order.limitPrice)}${order.triggeredAt ? ' · Stop reached' : ''}`,
        ];
    }
    return [`${order.type === 'STOP_LOSS' ? 'Stop' : 'Limit'} ${inr(order.targetPrice)}`, null];
}

export function newOrderId() {
    // Secure randomness on localhost and HTTPS. Do not fall back to Math.random.
    return globalThis.crypto.randomUUID();
}

// Rejection reasons are stored as the server's text, so match them exactly before showing anything.
const STORED_REASONS = new Map([
    ['Insufficient virtual cash', 'INSUFFICIENT_CASH'],
    ['Insufficient shares', 'INSUFFICIENT_SHARES'],
    ['Trade amount exceeds account limits', 'AMOUNT_LIMIT'],
    ['Holding exceeds account limits', 'HOLDING_LIMIT'],
    ['Cash balance exceeds account limits', 'CASH_LIMIT'],
]);

export function rejectionText(order) {
    if (!order.rejectionReason) return null;
    return rejectionMessage(STORED_REASONS.get(order.rejectionReason))
        ?? 'The simulator could not complete this order.';
}

export { isConnectivityFailure, isUncertain } from './api.js';

export const conditionalOrdersApi = {
    list: (token, { status, page = 0, size = 20, symbol } = {}, signal) => {
        const params = new URLSearchParams({ page, size });
        if (status) params.set('status', status);
        if (symbol) params.set('symbol', symbol);
        return request(`/orders?${params}`, { token, signal });
    },
    create: (token, { type, body }) => request(type === 'EXIT_PLAN' ? '/orders/exit-plans' : '/orders', {
        token, method: 'POST', body,
    }),
    modify: (token, id, change) => request(`/orders/${encodeURIComponent(id)}/modify`, {
        token, method: 'POST', body: change,
    }),
    cancel: (token, id) => request(`/orders/${encodeURIComponent(id)}/cancel`, {
        token, method: 'POST',
    }),
    preview: (token, body, signal) => request('/orders/estimate/preview', {
        token, method: 'POST', body, signal,
    }),
    /** The order, or an exit plan's orders, created by an earlier request; empty when none exists. */
    find: async (token, { type, body }) => {
        if (type === 'EXIT_PLAN') {
            const { items } = await conditionalOrdersApi.list(token, { symbol: body.symbol, size: 100 });
            return items.filter(order => order.exitPlanId === body.id);
        }
        try {
            return [await request(`/orders/${encodeURIComponent(body.id)}`, { token })];
        } catch (failure) {
            if (failure.status === 404) return [];
            throw failure;
        }
    },
};
