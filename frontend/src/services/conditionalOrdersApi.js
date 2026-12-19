import { request } from './api.js';
import { validateQuantity } from '../utils/format.js';

export const orderTypes = {
    LIMIT_BUY: 'Limit buy',
    LIMIT_SELL: 'Limit sell',
    STOP_LOSS: 'Stop-loss sell',
};

export function buildOrder(id, symbol, type, quantity, targetPrice) {
    const price = String(targetPrice).trim();
    if (!id || !/^[A-Z0-9.\-]{1,16}$/.test(symbol)
            || !Object.hasOwn(orderTypes, type) || !validateQuantity(quantity)
            || !/^\d{1,17}(\.\d{1,2})?$/.test(price) || !/[1-9]/.test(price)) {
        return null;
    }
    return { id, symbol, type, quantity: Number(quantity), targetPrice: price };
}

export function newOrderId() {
    // Secure randomness on localhost and HTTPS. Do not fall back to Math.random.
    return globalThis.crypto.randomUUID();
}

export { isConnectivityFailure, isUncertain } from './api.js';

export const conditionalOrdersApi = {
    list: (token, signal) => request('/conditional-orders', { token, signal }),
    create: (token, body) => request('/conditional-orders', { token, method: 'POST', body }),
    cancel: (token, id) => request(`/conditional-orders/${encodeURIComponent(id)}/cancel`, {
        token,
        method: 'POST',
    }),
};
