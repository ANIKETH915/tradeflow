import { multiplyPaise, parsePaise } from './format.js';

/** Exact value of an order at one price, and whether the account can cover it. */
export function orderFigures({ side, quantity }, price, availableCash, availableShares) {
    const cash = parsePaise(availableCash);
    const value = multiplyPaise(price, quantity);
    if (value === null || cash === null) return null;
    const buying = side === 'buy';
    const covered = buying ? value <= cash : quantity <= availableShares;
    return { value, covered, remaining: buying ? cash - value : cash + value };
}

export const samePrice = (left, right) => {
    const price = parsePaise(left);
    return price !== null && price === parsePaise(right);
};

/**
 * Compares a reviewed order with the latest quote. Null until a quote newer than the reviewed one
 * is known, so an outdated price is never presented as the latest.
 */
export function repriceOrder(review, stock, availableCash, availableShares) {
    if (stock.updatedAt === review.quotedAt && samePrice(stock.price, review.price)) return null;
    const latest = orderFigures(review, stock.price, availableCash, availableShares);
    const reviewed = orderFigures(review, review.price, availableCash, availableShares);
    return latest && reviewed && { ...latest, difference: latest.value - reviewed.value };
}
