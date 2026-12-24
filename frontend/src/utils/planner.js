import { inr, parsePaise } from './format.js';
import { distanceTo, tickOf, toTick } from './priceLevels.js';

/** The most orders that can wait at once. An exit plan uses two of them. */
export const PENDING_LIMIT = 50;
export const slotsFor = type => (type === 'EXIT_PLAN' ? 2 : 1);

/** The price fields each order type needs, with the name and colour of its marker. */
const FIELDS = {
    LIMIT_BUY: [['limitPrice', 'Buy limit', 'limit', -1]],
    LIMIT_SELL: [['limitPrice', 'Sell limit', 'gain', 1]],
    STOP_LOSS: [['stopPrice', 'Stop', 'loss', -1]],
    STOP_LIMIT: [['stopPrice', 'Stop', 'loss', -1], ['limitPrice', 'Limit', 'limit', -1]],
    TRAILING_STOP: [['trailValue', 'Trailing stop', 'loss', -1]],
    EXIT_PLAN: [['takeProfitPrice', 'Take-profit', 'gain', 1], ['stopPrice', 'Stop', 'loss', -1]],
};
export const priceFields = type => FIELDS[type].map(([field]) => field);

const paise = value => (Math.round(value * 100) / 100).toFixed(2);

/** The markers a draft order puts on the chart. A price that is missing or not valid yet has no marker. */
export function planLevels(type, form, price, tick) {
    return FIELDS[type].flatMap(([field, label, tone]) => {
        const typed = Number(form[field]);
        if (!(typed > 0)) return [];
        const value = field !== 'trailValue' ? typed
            : form.trailMode === 'amount' ? price - typed : price * (1 - typed / 100);
        // The server rounds a trailing stop down to a price the stock can have.
        const shown = field === 'trailValue' ? Number(toTick(value, tick, Math.floor)) : Math.round(value * 100) / 100;
        return value > 0 ? [{ key: field, label, tone, price: shown }] : [];
    });
}

/** The form change that puts one marker at a price. A trailing stop stores its distance instead. */
export function moveLevel(field, form, price, target, tick) {
    if (field !== 'trailValue') return { [field]: toTick(target, tick) };
    const gap = price - target;
    return { trailValue: form.trailMode === 'amount' ? toTick(gap, tick) : paise(Math.max(.1, Math.min(50, gap / price * 100))) };
}

/** Prices a set distance from the current one, as a place to start from. */
export function startFrom(type, price, percent, tick) {
    if (type === 'TRAILING_STOP') return { trailMode: 'percent', trailValue: paise(percent) };
    return Object.fromEntries(FIELDS[type].map(([field, , , way]) => {
        // The limit of a stop-limit starts a little under its stop, so there is room to fill.
        const away = type === 'STOP_LIMIT' && field === 'limitPrice' ? percent * 1.2 : percent;
        return [field, toTick(price * (1 + way * away / 100), tick)];
    }));
}

/** Says which prices a stock can have when a typed one falls between two of them. */
export function stepProblem(type, form, stock, saved = {}) {
    const tick = tickOf(stock);
    const step = parsePaise(tick);
    for (const field of priceFields(type)) {
        if (field === 'trailValue' && form.trailMode !== 'amount') continue;
        const typed = parsePaise(form[field]);
        // A price that an older order already has may stay.
        const kept = saved[field === 'trailValue' ? 'trailAmount' : field];
        if (!typed || typed % step === 0n || typed === parsePaise(kept)) continue;
        const below = typed / step * step;
        const options = [below, below + step].filter(Boolean).map(value => inr(Number(value) / 100));
        return `Prices of ${stock.companyName} move in steps of ${inr(tick)}. Use ${options.join(' or ')}.`;
    }
    return '';
}

/** The next price a waiting order needs, and how far away it is. */
export function waitingFor(order, price) {
    const limitNext = order.type === 'STOP_LIMIT' && Boolean(order.triggeredAt);
    const target = limitNext ? order.limitPrice : order.targetPrice;
    return { target, above: limitNext || order.type === 'LIMIT_SELL', ...distanceTo(price, target, limitNext || order.type === 'LIMIT_SELL') };
}

/** Orders placed before cash and shares were held have nothing set aside. */
export const notHeld = order => !order.exitPlanId && !(order.reservedCash > 0) && !(order.reservedQuantity > 0);
