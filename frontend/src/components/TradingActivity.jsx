import { useRef, useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';

import StockMark from './landing/StockMark.jsx';
import OrderEditor from './OrderEditor.jsx';
import { AlertDialog } from './StockHeader.jsx';
import { describePrices, orderTypes } from '../services/conditionalOrdersApi.js';
import { useTextWidth } from '../hooks/useOverview.js';
import { dateTime, inr, pct, signedMoney, tone } from '../utils/format.js';

export const Company = ({ symbol, name, note }) => (
    <span className="mk-company"><StockMark symbol={symbol} /><span className="ov-company"><b>{name}</b><small>{note ?? symbol}</small></span></span>
);

/** A table where there is room. Elsewhere one short block per row, with the `lead` figure beside its name. */
export function Records({ label, columns, rows, wide, lead }) {
    if (wide) {
        return (
            <table className="mk-table" aria-label={label}>
                <thead><tr>{columns.map(([key, name]) => <th scope="col" key={key}>{name || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
                <tbody>
                    {rows.map(row => <tr key={row.id} data-selected={row.selected || undefined}>{columns.map(([key], index) => (index ? <td key={key}>{row[key]}</td> : <th scope="row" key={key}>{row[key]}</th>))}</tr>)}
                </tbody>
            </table>
        );
    }
    const [[name], ...rest] = columns;
    return (
        <ul className="mk-blocks" aria-label={label}>
            {rows.map(row => (
                <li key={row.id}>
                    <div>{row[name]}<span className="mk-lead">{row[lead]}</span></div>
                    <dl>{rest.filter(([key, title]) => title && key !== lead && key !== 'bar').map(([key, title]) => <div key={key}><dt>{title}</dt><dd>{row[key]}</dd></div>)}</dl>
                    {row.actions}
                </li>
            ))}
        </ul>
    );
}

export default function TradingActivity({
    stock, stocks, portfolio, history, waiting, watch, disabled, cancelDisabled, onSelect, onNavigate, onClosePosition, onCancel, onModify,
}) {
    const [tab, setTab] = useState('positions');
    const [editing, setEditing] = useState(null);
    const [alerting, setAlerting] = useState(false);
    const [ref, width] = useTextWidth(720);
    const list = useRef(null);
    const wide = width >= 625;
    const roomy = width >= 715;
    const nameOf = symbol => stocks.find(item => item.symbol === symbol)?.companyName ?? symbol;

    const holdings = portfolio.holdings;
    const orders = waiting.items;
    const trades = history?.items ?? null;
    const alerts = [...watch.alerts].filter(alert => !alert.triggeredAt || !alert.acknowledgedAt)
        .sort((a, b) => Boolean(b.triggeredAt) - Boolean(a.triggeredAt) || a.symbol.localeCompare(b.symbol));
    const count = value => (value === undefined || value === null ? '' : ` (${value.toLocaleString('en-IN')})`);
    const tabs = [
        ['positions', `My positions${count(holdings.length)}`], ['orders', `Open orders${count(orders?.length)}`],
        ['trades', `Recent trades${count(history?.totalElements)}`], ['alerts', `Price alerts${count(watch.ready ? alerts.length : null)}`],
    ];

    function keys(event) {
        const index = tabs.findIndex(([key]) => key === tab);
        const next = { ArrowRight: (index + 1) % 4, ArrowLeft: (index + 3) % 4, Home: 0, End: 3 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        setTab(tabs[next][0]);
        list.current.children[next].focus();
    }

    const link = (page, text) => <button type="button" className="ov-link" onClick={() => onNavigate(page)}>{text} <ArrowRight aria-hidden="true" /></button>;
    const panels = {
        positions: () => (!holdings.length ? <p className="mk-empty">You don’t own any shares right now. Shares you buy will show up here.</p> : (
            <Records label="My positions" lead="result" wide={wide}
                columns={[['name', 'Company'], ['quantity', 'Quantity'], ['cost', 'Average cost'], ['price', 'Current price'], ['value', 'Market value'], ['result', 'Unrealized P&L'], ['actions', '']].filter(([key]) => roomy || !wide || key !== 'price')}
                rows={[...holdings].sort((a, b) => (b.symbol === stock.symbol) - (a.symbol === stock.symbol)).map(holding => ({
                    id: holding.symbol, selected: holding.symbol === stock.symbol,
                    name: <Company symbol={holding.symbol} name={holding.companyName} />,
                    quantity: <>{holding.quantity.toLocaleString('en-IN')}{holding.reservedQuantity > 0 && <small>{holding.availableQuantity} available</small>}</>,
                    cost: inr(holding.averagePrice), price: inr(holding.currentPrice), value: inr(holding.marketValue),
                    result: <span className={tone(holding.unrealizedPnl)}>{signedMoney(holding.unrealizedPnl)}<small>{pct(holding.costBasis > 0 ? holding.unrealizedPnl / holding.costBasis * 100 : null)}</small></span>,
                    actions: (
                        <span className="mk-row-actions">
                            <button type="button" className="mk-tool" aria-label={`Trade ${holding.companyName}`} onClick={() => onSelect(holding.symbol, true)}>Trade</button>
                            <button type="button" className="mk-tool" aria-label={`Close ${holding.companyName} position`} disabled={disabled || !holding.availableQuantity}
                                title={holding.availableQuantity ? undefined : 'All of these shares are held for waiting orders'} onClick={() => onClosePosition(holding)}>Close</button>
                        </span>
                    ),
                }))} />
        )),
        orders: () => (!orders ? <p className="mk-empty">{waiting.error || 'Loading your orders…'}</p>
            : !orders.length ? <p className="mk-empty">No orders are waiting. Limit, stop and exit orders show up here until they fill.</p> : (
                <>
                    <Records label="Open orders" lead="price" wide={wide}
                        columns={[['name', 'Order'], ['quantity', 'Quantity'], ['price', 'Price'], ['held', 'Held'], ['expires', 'Expires'], ['actions', '']]}
                        rows={orders.map(order => {
                            const [price, terms] = describePrices(order);
                            const label = `${nameOf(order.symbol)} ${orderTypes[order.type].toLowerCase()}`;
                            return {
                                id: order.id, name: <Company symbol={order.symbol} name={nameOf(order.symbol)} note={`${orderTypes[order.type]}${order.exitPlanId ? ', exit plan' : ''}`} />,
                                quantity: order.quantity.toLocaleString('en-IN'), price: <>{price}{terms && <small>{terms}</small>}</>,
                                held: order.reservedCash > 0 ? inr(order.reservedCash) : order.reservedQuantity > 0 ? `${order.reservedQuantity} ${order.reservedQuantity === 1 ? 'share' : 'shares'}`
                                    : order.exitPlanId ? 'With its pair' : <span title="Edit this order to hold what it needs">Not held</span>,
                                expires: order.expiresAt ? dateTime(order.expiresAt) : 'Until cancelled',
                                actions: (
                                    <span className="mk-row-actions">
                                        <button type="button" className="mk-tool" aria-label={`Edit ${label}`} disabled={disabled} onClick={() => setEditing(order)}>Edit</button>
                                        <button type="button" className="mk-tool" aria-label={`Cancel ${label}`} disabled={cancelDisabled} onClick={() => onCancel(order)}>Cancel</button>
                                    </span>
                                ),
                            };
                        })} />
                    {link('conditional', 'View all conditional orders')}
                </>
            )),
        trades: () => (!trades ? <p className="mk-empty">Loading your trades…</p>
            : !trades.length ? <p className="mk-empty">Your completed trades will be listed here.</p> : (
                <>
                    <Records label="Recent trades" lead="total" wide={wide}
                        columns={[['name', 'Trade'], ['quantity', 'Quantity'], ['price', 'Price'], ['total', 'Total'], ['result', 'Realized P&L'], ['time', 'Filled']]}
                        rows={trades.slice(0, 5).map(trade => ({
                            id: trade.id, name: <Company symbol={trade.symbol} name={nameOf(trade.symbol)} note={trade.side === 'BUY' ? 'Bought' : 'Sold'} />,
                            quantity: trade.quantity.toLocaleString('en-IN'), price: inr(trade.unitPrice), total: inr(trade.totalAmount),
                            result: trade.side === 'BUY' ? '—' : <span className={tone(trade.realizedPnl)}>{signedMoney(trade.realizedPnl)}</span>, time: dateTime(trade.executedAt),
                        }))} />
                    {link('orders', 'View order history')}
                </>
            )),
        alerts: () => (!watch.ready ? <p className="mk-empty">{watch.error || 'Loading your price alerts…'}</p> : (
            <>
                {!alerts.length ? <p className="mk-empty">No price alerts. Set one to know when a price is reached.</p> : (
                    <Records label="Price alerts" lead="target" wide={wide}
                        columns={[['name', 'Company'], ['target', 'Alert me at'], ['price', 'Current price'], ['status', 'Status'], ['actions', '']]}
                        rows={alerts.map(alert => ({
                            id: alert.id, name: <Company symbol={alert.symbol} name={nameOf(alert.symbol)} />,
                            target: `${inr(alert.targetPrice)} or ${alert.direction === 'ABOVE' ? 'above' : 'below'}`, price: inr(stocks.find(item => item.symbol === alert.symbol)?.price),
                            status: alert.triggeredAt ? <b>Reached<small>{dateTime(alert.triggeredAt)}</small></b> : 'Watching',
                            actions: (
                                <span className="mk-row-actions">
                                    {alert.triggeredAt && <button type="button" className="mk-tool" disabled={watch.disabled} onClick={() => watch.readAlert(alert.id)}>Mark read</button>}
                                    <button type="button" className="mk-tool" aria-label={`Remove ${nameOf(alert.symbol)} alert`} disabled={watch.disabled} onClick={() => watch.removeAlert(alert.id)}>Remove</button>
                                </span>
                            ),
                        }))} />
                )}
                <button type="button" className="ov-link" disabled={watch.disabled} onClick={() => setAlerting(true)}><Plus aria-hidden="true" /> New alert for {stock.companyName}</button>
            </>
        )),
    };

    return (
        <section className="mk-card mk-activity" ref={ref} aria-label="Trading activity">
            <div className="mk-tabs" role="tablist" aria-label="Trading activity" ref={list} onKeyDown={keys}>
                {tabs.map(([key, label]) => (
                    <button type="button" key={key} id={`mk-tab-${key}`} role="tab" aria-selected={tab === key} aria-controls="mk-tabpanel" tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)}>{label}</button>
                ))}
            </div>
            <div id="mk-tabpanel" role="tabpanel" aria-labelledby={`mk-tab-${tab}`}>{panels[tab]()}</div>
            {editing && <OrderEditor key={editing.id} order={editing} stock={stocks.find(item => item.symbol === editing.symbol)} disabled={disabled} onClose={() => setEditing(null)} onSave={onModify} />}
            {alerting && <AlertDialog stock={stock} watch={watch} onClose={() => setAlerting(false)} />}
        </section>
    );
}
