import { ArrowRight } from 'lucide-react';
import StockMark from '../landing/StockMark.jsx';
import { orderTypes } from '../../services/conditionalOrdersApi.js';
import { dateTime, hidden, inr, pct } from '../../utils/format.js';
import { notHeld, waitingFor } from '../../utils/planner.js';
import { distanceTo } from '../../utils/priceLevels.js';

export function RecentActivity({ history, stocks, hide, onNavigate }) {
    const trades = history?.items.slice(0, 5);
    const nameOf = symbol => stocks.find(stock => stock.symbol === symbol)?.companyName ?? symbol;
    return (
        <section aria-labelledby="ov-activity">
            <header>
                <h2 id="ov-activity">Recent trades</h2>
                {trades?.length > 0 && <button type="button" className="ov-link" onClick={() => onNavigate('orders')}>All trades <ArrowRight aria-hidden="true" /></button>}
            </header>
            {!trades ? <div className="ov-bone" role="status" aria-label="Loading recent trades" />
                : !trades.length ? <p className="ov-note">Trades you make are listed here, newest first.</p>
                    : (
                        <ol className="ov-timeline">
                            {trades.map(trade => (
                                <li key={trade.id} data-side={trade.side}>
                                    <p>
                                        <b>{trade.side === 'BUY' ? 'Bought' : 'Sold'} {hide ? '' : `${trade.quantity} `}{nameOf(trade.symbol)}</b>
                                        <span>{hide ? hidden : inr(trade.totalAmount)}</span>
                                    </p>
                                    <p><small>{hide ? 'Price hidden' : `${inr(trade.unitPrice)} per share`}</small><small>Filled {dateTime(trade.executedAt)}</small></p>
                                </li>
                            ))}
                        </ol>
                    )}
        </section>
    );
}

const SHOWN = 6;

/** Orders and price alerts that are waiting for a price, the closest one first. */
export function Waiting({ orders, alerts, stocks, hide, backendReady, onNavigate }) {
    const { pending, error } = orders;
    const stockOf = symbol => stocks.find(stock => stock.symbol === symbol);
    const active = alerts?.filter(alert => !alert.triggeredAt);
    const rows = pending && active && [
        ...pending.map(order => {
            const stock = stockOf(order.symbol);
            return {
                key: order.id, page: 'conditional', symbol: order.symbol, away: stock && waitingFor(order, stock.price).percent,
                title: `${order.type === 'LIMIT_BUY' ? 'Buy' : 'Sell'} ${hide ? '' : `${order.quantity.toLocaleString('en-IN')} `}${stock?.companyName ?? order.symbol}`,
                text: `${orderTypes[order.type]} at ${inr(order.targetPrice)}`,
            };
        }),
        ...active.map(alert => {
            const stock = stockOf(alert.symbol);
            return {
                key: alert.id, page: 'watchlist', symbol: alert.symbol, away: stock && distanceTo(stock.price, alert.targetPrice, alert.direction === 'ABOVE').percent,
                title: `${stock?.companyName ?? alert.symbol} price alert`, text: `${alert.direction === 'ABOVE' ? 'At or above' : 'At or below'} ${inr(alert.targetPrice)}`,
            };
        }),
    ].sort((a, b) => Math.abs(a.away ?? 1e9) - Math.abs(b.away ?? 1e9));
    const unheld = pending?.filter(notHeld).length;
    return (
        <section aria-labelledby="ov-waiting">
            <header>
                <h2 id="ov-waiting">Waiting for a price</h2>
                {pending?.length > 0 && <button type="button" className="ov-link" onClick={() => onNavigate('conditional')}>All orders <ArrowRight aria-hidden="true" /></button>}
            </header>
            {!rows ? (error || !backendReady ? <p className="ov-note">{error || 'Orders return when TradeFlow reconnects.'}</p>
                : <div className="ov-bone" role="status" aria-label="Loading orders" />)
                : !rows.length ? (
                    <>
                        <p className="ov-note">Set the price you want and the simulator watches it for you. Orders and price alerts wait here until then.</p>
                        <div className="ov-choices">
                            <button type="button" className="ov-button" onClick={() => onNavigate('conditional')}>Plan an order</button>
                            <button type="button" className="ov-button" onClick={() => onNavigate('watchlist')}>Set an alert</button>
                        </div>
                    </>
                ) : (
                    <>
                        <ul className="ov-waiting">
                            {rows.slice(0, SHOWN).map(row => (
                                <li key={row.key}>
                                    <button type="button" onClick={() => onNavigate(row.page)}>
                                        <StockMark symbol={row.symbol} />
                                        <span className="ov-company"><b>{row.title}</b><small>{row.text}</small></span>
                                        {row.away != null && <span>{pct(row.away)}<small>to go</small></span>}
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {rows.length > SHOWN && <p className="ov-note">{rows.length - SHOWN} more further from their price.</p>}
                        {unheld > 0 && <p className="ov-note">{unheld} {unheld === 1 ? 'order has' : 'orders have'} no cash or shares held. Edit {unheld === 1 ? 'it' : 'them'} under Conditional Orders to fix that.</p>}
                        {error && <p className="ov-note">Showing the last loaded orders. {error}</p>}
                    </>
                )}
        </section>
    );
}
