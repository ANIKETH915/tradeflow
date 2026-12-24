/** Figures for Order History. They all come from executed trades. */

const cents = value => Math.round(Number(value) * 100);
const two = value => String(value).padStart(2, '0');

/** The calendar day of a moment on this device, as YYYY-MM-DD. */
export function dayOf(value) {
    const date = new Date(value);
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
export const dateOf = day => new Date(`${day}T12:00:00`);
export const shiftDay = (day, by) => {
    const date = dateOf(day);
    date.setDate(date.getDate() + by);
    return dayOf(date);
};
export function shiftMonth(month, by) {
    const [year, number] = month.split('-').map(Number);
    return dayOf(new Date(year, number - 1 + by, 1)).slice(0, 7);
}

/** The weeks of a month, starting on Sunday. Days outside the month are empty. */
export function weeksOf(month) {
    const [year, number] = month.split('-').map(Number);
    const count = new Date(year, number, 0).getDate();
    const days = [...Array(new Date(year, number - 1, 1).getDay()).fill(null), ...Array.from({ length: count }, (_, index) => `${month}-${two(index + 1)}`)];
    while (days.length % 7) days.push(null);
    return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

export const outcomeOf = trade => (trade.side === 'BUY' ? null : cents(trade.realizedPnl) > 0 ? 'profit' : cents(trade.realizedPnl) < 0 ? 'loss' : 'even');

/** What the shares in one trade cost: the amount paid, or for a sale its proceeds less the recorded result. */
export const costOf = trade => (cents(trade.totalAmount) - (trade.side === 'SELL' ? cents(trade.realizedPnl) : 0)) / 100;

export function summarize(trades) {
    const total = { orders: trades.length, buys: 0, sells: 0, bought: 0, sold: 0, realized: 0, cost: 0, profit: 0, loss: 0, even: 0 };
    for (const trade of trades) {
        if (trade.side === 'BUY') {
            total.buys += 1;
            total.bought += cents(trade.totalAmount);
        } else {
            total.sells += 1;
            total.sold += cents(trade.totalAmount);
            total.realized += cents(trade.realizedPnl);
            total.cost += cents(costOf(trade));
            total[outcomeOf(trade)] += 1;
        }
    }
    for (const key of ['bought', 'sold', 'realized', 'cost']) total[key] /= 100;
    return total;
}

const groupBy = (trades, keyOf) => {
    const groups = new Map();
    for (const trade of trades) {
        const key = keyOf(trade);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(trade);
    }
    return groups;
};
export const byDay = trades => [...groupBy(trades, trade => dayOf(trade.executedAt))].map(([day, items]) => ({ day, items }));
export const activityOf = trades => new Map([...groupBy(trades, trade => dayOf(trade.executedAt))].map(([day, items]) => [day, summarize(items)]));
export const bySymbol = trades => [...groupBy(trades, trade => trade.symbol)].map(([symbol, items]) => ({ symbol, ...summarize(items) }))
    .sort((a, b) => b.bought + b.sold - a.bought - a.sold);

export const NO_FILTERS = { query: '', side: 'ALL', symbol: '', from: '', to: '', result: '', sort: 'newest' };

/** Whether anything narrows the list. Sorting only changes the order. */
export const isNarrowed = filters => Object.keys(NO_FILTERS).some(key => key !== 'sort' && filters[key].trim() !== NO_FILTERS[key]);

export function filterTrades(trades, filters, nameOf) {
    const query = filters.query.trim().toLowerCase().replace(/^#/, '');
    const kept = trades.filter(trade => {
        const day = dayOf(trade.executedAt);
        return (filters.side === 'ALL' || trade.side === filters.side) && (!filters.symbol || trade.symbol === filters.symbol)
            && (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to)
            && (!filters.result || outcomeOf(trade) === filters.result)
            && (!query || trade.symbol.toLowerCase().includes(query) || nameOf(trade.symbol).toLowerCase().includes(query) || trade.id.toLowerCase().startsWith(query));
    });
    const newest = (a, b) => Date.parse(b.executedAt) - Date.parse(a.executedAt) || b.id.localeCompare(a.id);
    return kept.sort(filters.sort === 'oldest' ? (a, b) => newest(b, a) : newest);
}

/** Page numbers to offer, with a gap marked by null. */
export function pageLinks(page, pages) {
    const wanted = [...new Set([0, page - 1, page, page + 1, pages - 1])].filter(item => item >= 0 && item < pages).sort((a, b) => a - b);
    return wanted.flatMap((item, index) => (index && item - wanted[index - 1] > 1 ? [null, item] : [item]));
}

const cell = value => {
    const text = String(value);
    // A leading sign or equals mark would run as a formula in a spreadsheet.
    const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** The same columns as the complete export, for the trades on screen. */
export const journalCsv = trades => [
    ['id', 'executed_at', 'symbol', 'side', 'quantity', 'unit_price_inr', 'total_amount_inr', 'realized_pnl_inr'],
    ...trades.map(trade => [trade.id, trade.executedAt, trade.symbol, trade.side, trade.quantity,
        ...[trade.unitPrice, trade.totalAmount, trade.realizedPnl].map(value => Number(value).toFixed(2))]),
].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
