import { orderFigures } from './orderReview.js';
import { emptyOrderForm } from '../services/conditionalOrdersApi.js';
import { paiseToNumber } from './format.js';

/** Order types by the side they belong to. A limit order works on both. */
export const TICKET_TYPES = {
    MARKET: ['Market order', 'market', 'Buy or sell now at the current simulated price.'],
    LIMIT: ['Limit order', 'limit', 'Wait for the price you choose, or better.'],
    STOP_LOSS: ['Stop-loss', 'stop', 'Sell if the price falls to your trigger.'],
    STOP_LIMIT: ['Stop-limit', 'stopLimit', 'Sell after a trigger, but never below your limit.'],
    TRAILING_STOP: ['Trailing stop', 'trailing', 'Sell when the price falls back by a set distance.'],
    EXIT_PLAN: ['Exit plan', 'plan', 'Set a take-profit and a stop on the same shares.'],
};
export const typesFor = side => (side === 'buy' ? ['MARKET', 'LIMIT'] : Object.keys(TICKET_TYPES));

/** The conditional order type the server knows, or null for a market order. */
export const serverType = ({ side, type }) =>
    (type === 'MARKET' ? null : type === 'LIMIT' ? (side === 'buy' ? 'LIMIT_BUY' : 'LIMIT_SELL') : type);

export const newDraft = (symbol, side = 'buy') => ({ symbol, side, type: 'MARKET', form: emptyOrderForm });

/** Changes to a draft. A price typed for one kind of order never carries into another. */
export function changeDraft(draft, patch) {
    const side = patch.side ?? draft.side;
    const wanted = patch.type ?? draft.type;
    const type = typesFor(side).includes(wanted) ? wanted : 'MARKET';
    const moved = side !== draft.side || type !== draft.type;
    const form = moved
        ? { ...emptyOrderForm, quantity: draft.form.quantity, timeInForce: draft.form.timeInForce, expiresAt: draft.form.expiresAt }
        : draft.form;
    return { ...draft, side, type, form: { ...form, ...patch.form } };
}

/** One share, about half and the most possible, leaving out anything the account cannot cover. */
export function quickSizes(limit) {
    return [...new Set([1, Math.floor(limit / 2), limit])].filter(size => size > 0 && size <= limit);
}

/** The most shares an order can use at one price. */
export function orderLimit({ side, price, cash, sellable }) {
    const most = side === 'sell' ? sellable : price > 0n && cash !== null ? Number(cash / price) : 0;
    return Math.min(1_000_000, most);
}

/** What the account has now and would have after this order. Null until the order is complete enough to tell. */
export function impactOf({ draft, quantity, price, portfolio, owned, sellable, previews }) {
    const buying = draft.side === 'buy';
    const cash = portfolio.availableCash;
    if (draft.type === 'MARKET') {
        const figures = quantity ? orderFigures({ side: draft.side, quantity }, price, cash, sellable) : null;
        if (!figures) return { cash: [cash, null], owned: [owned, null], value: null, covered: false, waiting: false };
        return {
            cash: [cash, figures.covered ? paiseToNumber(figures.remaining) : null],
            owned: [owned, figures.covered ? owned + (buying ? quantity : -quantity) : null],
            value: paiseToNumber(figures.value), covered: figures.covered, waiting: false,
        };
    }
    const [first, second] = previews ?? [];
    const covered = Boolean(first) && first.issues.every(issue => issue.code === 'QUOTE_STALE');
    // An order that already meets the price fills at once. Otherwise it holds cash or shares while it waits.
    const waiting = !first || first.priceBasis !== 'CURRENT_QUOTE';
    return {
        cash: [cash, covered && (buying || !waiting) ? first.cashAfter : null],
        shares: !buying && waiting ? [sellable, covered ? sellable - first.quantity : null] : null,
        owned: [owned, covered ? first.quantityAfter : null],
        value: first?.estimatedValue ?? null, otherValue: second?.estimatedValue ?? null, covered, waiting,
    };
}

/** The gain and loss an exit plan sets up, and how much is gained for each rupee at risk. */
export function rewardOf(previews) {
    if (previews?.length !== 2) return null;
    const [gain, loss] = previews.map(preview => preview.estimatedRealizedPnl);
    return { gain, loss, ratio: gain > 0 && loss < 0 ? gain / -loss : null };
}
