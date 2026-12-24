import { START_CASH, samplePath } from './sampleMarket.js';

/*
 * One made-up account. Only the trades below are typed in; every total on the page
 * is worked out from them, the same way TradeFlow values a real practice account.
 */
export const account = {
    realized: 1_240,
    holdings: [
        { symbol: 'AAPL', name: 'Apple', shares: 2, paid: 17_420, price: 17_850 },
        { symbol: 'GOOGL', name: 'Google', shares: 1, paid: 13_980, price: 14_200 },
    ],
    // One pending limit buy. Its cash is set aside until it fills or is cancelled.
    order: { symbol: 'AMZN', name: 'Amazon', shares: 1, limit: 16_500 },
};

export function summarize({ realized, holdings, order }, start = START_CASH) {
    const cost = holdings.reduce((sum, item) => sum + item.shares * item.paid, 0);
    const value = holdings.reduce((sum, item) => sum + item.shares * item.price, 0);
    const reserved = order.shares * order.limit;
    const cash = start + realized - cost;
    const total = cash + value;
    const share = amount => amount / total * 100;
    return {
        total,
        value,
        reserved,
        realized,
        available: cash - reserved,
        unrealized: value - cost,
        gain: (total - start) / start * 100,
        allocation: [
            ...holdings.map(item => ({ label: item.name, share: share(item.shares * item.price) })),
            { label: 'Reserved cash', share: share(reserved) },
            { label: 'Available cash', share: share(cash - reserved) },
        ],
    };
}

/** Daily account values over 30 days, from the opening balance to `total`. */
export function sampleHistory(total, start = START_CASH) {
    const wave = samplePath(1000, 121, 42, 19);
    return wave.map((value, i) => {
        const along = i / (wave.length - 1);
        // Remove the walk's own drift so both ends land exactly on the known values.
        const drift = wave[0] + (wave.at(-1) - wave[0]) * along;
        return start + (total - start) * along + (value - drift) / 1000 * start * .55;
    });
}
