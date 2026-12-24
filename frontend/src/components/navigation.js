import {
    Bell, ChartCandlestick, ChartNoAxesCombined, ClipboardList, FlaskConical, LayoutDashboard, ListOrdered, Wallet,
} from 'lucide-react';

/** Every signed-in page: key, name, icon and the drawer group it belongs to. */
export const pages = [
    ['overview', 'Personal Overview', LayoutDashboard, 'Overview'],
    ['market', 'Market & Trade', ChartCandlestick, 'Trading'],
    ['watchlist', 'Watchlist & Alerts', Bell, 'Trading'],
    ['conditional', 'Conditional Orders', ClipboardList, 'Trading'],
    ['portfolio', 'Portfolio', Wallet, 'Portfolio'],
    ['analytics', 'Performance Analytics', ChartNoAxesCombined, 'Portfolio'],
    ['research', 'Strategy Lab', FlaskConical, 'Research'],
    ['orders', 'Order History', ListOrdered, 'Activity'],
];

/** The four main links, with the pages that keep each one marked. */
export const mainLinks = [
    ['overview', 'Overview', LayoutDashboard, ['overview']],
    ['market', 'Markets', ChartCandlestick, ['market', 'watchlist']],
    ['portfolio', 'Portfolio', Wallet, ['portfolio', 'analytics']],
    ['orders', 'Orders', ListOrdered, ['orders', 'conditional']],
];

/** What the live price connection is doing, in words a trader can act on. */
export function connectionState(readiness, stream, wasConnected) {
    if (readiness === 'unavailable') {
        return ['unavailable', 'Unavailable', 'TradeFlow can’t be reached. Trading is paused until it returns.'];
    }
    if (readiness !== 'ready') {
        return wasConnected
            ? ['waiting', 'Reconnecting', 'Trading is paused until the connection returns.']
            : ['waiting', 'Connecting', 'Connecting to TradeFlow.'];
    }
    if (stream === 'connected') return ['live', 'Simulation connected', 'Simulated prices update as they change.'];
    if (stream === 'connecting' && !wasConnected) return ['waiting', 'Connecting', 'Connecting to simulated prices.'];
    return ['waiting', 'Reconnecting', 'Prices refresh every minute until live updates return.'];
}

export const initialsOf = name =>
    name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
