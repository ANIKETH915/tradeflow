import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Hourglass, Link2, Pencil, X } from 'lucide-react';

import { Modal } from './Explain.jsx';
import { plural } from './OrderImpact.jsx';
import { Segment } from './PageParts.jsx';
import { Company, Records } from './TradingActivity.jsx';
import { useTextWidth } from '../hooks/useOverview.js';
import { describePrices, orderTypes, rejectionText } from '../services/conditionalOrdersApi.js';
import { dateTime, inr, pct } from '../utils/format.js';
import { notHeld, waitingFor } from '../utils/planner.js';

const expiry = order => (order.expiresAt ? dateTime(order.expiresAt) : 'Until cancelled');

/** Asks before an order is cancelled, and says what happens to the other half of an exit plan. */
export function CancelOrder({ order, name, disabled, onConfirm, onClose }) {
    return (
        <Modal title="Cancel this order?" className="pg-sheet" onClose={onClose}>
            <div className="mk-subject"><Company symbol={order.symbol} name={name} note={`${orderTypes[order.type]} · ${plural(order.quantity, 'share')}`} /></div>
            <dl className="mk-facts"><div><dt>Waiting for</dt><dd>{describePrices(order).filter(Boolean).join(', ')}</dd></div></dl>
            <p className="mk-hint">{order.exitPlanId ? 'This is one half of an exit plan. If the other half is still waiting, it stays active and its shares stay held.'
                : notHeld(order) ? 'Nothing is held for this order.' : `The ${order.reservedCash > 0 ? 'cash' : 'shares'} held for it will be available again.`}</p>
            <div className="mk-choices">
                <button type="button" className="ov-button" onClick={onClose}>Keep order</button>
                <button type="button" className="mk-submit" data-side="sell" disabled={disabled} onClick={onConfirm}>Cancel order</button>
            </div>
        </Modal>
    );
}

function Distance({ order, price }) {
    if (!price) return '—';
    const { amount, percent } = waitingFor(order, price);
    return <>{inr(Math.abs(amount))} {amount > 0 ? 'up' : 'down'}<small>{pct(percent)}</small></>;
}

export function PendingOrders({ orders, stocks, watching, disabled, cancelDisabled, onEdit, onCancel, onPick }) {
    const [ref, width] = useTextWidth(960);
    const [open, setOpen] = useState(null);
    const quote = order => stocks.find(stock => stock.symbol === order.symbol);
    const nameOf = order => quote(order)?.companyName ?? order.symbol;
    // The two halves of an exit plan are listed together.
    const plans = orders.map(order => order.exitPlanId ?? order.id);
    const listed = orders.map((order, index) => [order, plans.indexOf(plans[index]), index]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([order]) => order);
    const linked = order => order.exitPlanId && plans.filter(id => id === order.exitPlanId).length > 1;
    // The simulator closes an ended order in its next cycle. What it held is already free.
    const status = order => (!watching ? <b className="co-state">Reconnecting</b>
        : order.expiresAt && Date.parse(order.expiresAt) <= Date.now() ? <b className="co-state">Expiring</b>
        : notHeld(order) ? <b className="co-state" data-tone="warn" title="Edit this order to hold what it needs">Not held</b>
            : <b className="co-state" data-tone="live">{order.triggeredAt ? 'Stop reached' : 'Watching'}</b>);
    const held = order => (order.reservedCash > 0 ? inr(order.reservedCash) : order.reservedQuantity > 0 ? plural(order.reservedQuantity, 'share') : order.exitPlanId ? 'With its pair' : 'Nothing');
    const actions = order => {
        const label = `${nameOf(order)} ${orderTypes[order.type].toLowerCase()}`;
        return (
            <span className="mk-row-actions">
                <button type="button" className="mk-tool" aria-label={`Edit ${label}`} disabled={disabled} onClick={() => onEdit(order)}><Pencil aria-hidden="true" />Edit</button>
                <button type="button" className="mk-tool" aria-label={`Cancel ${label}`} disabled={cancelDisabled} onClick={() => onCancel(order)}><X aria-hidden="true" />Cancel</button>
            </span>
        );
    };
    const type = order => <>{orderTypes[order.type]}{order.exitPlanId && <em className="co-link" title={linked(order) ? 'When one half fills, the other is cancelled' : 'The other half of this plan has ended'}><Link2 aria-hidden="true" />Exit plan</em>}</>;
    const price = order => {
        const [main, terms] = describePrices(order);
        return <>{main}{terms && <small>{terms}</small>}</>;
    };
    const roomy = width >= 1000;

    return (
        <section className="mk-card pg-card mk-activity co-list" ref={ref} aria-labelledby="co-pending">
            <header className="mk-panel-title"><h2 id="co-pending">Pending orders <span>{orders.length || ''}</span></h2></header>
            {!orders.length ? <div className="pg-blank"><Hourglass aria-hidden="true" /><p>No orders are waiting. Set a price above, then review the order to place it.</p></div>
                : width >= 760 ? (
                    <Records wide label="Pending orders"
                        columns={[['name', 'Order'], ['quantity', 'Quantity'], ['price', 'Waiting for'], ['now', 'Current price'], ['distance', 'Distance'], ['held', 'Held'], ['expires', 'Expires'], ['status', 'Status'], ['actions', '']].filter(([key]) => roomy || !['now', 'held'].includes(key))}
                        rows={listed.map(order => ({
                            id: order.id, name: <button type="button" className="co-name" onClick={() => onPick(order.symbol)}><Company symbol={order.symbol} name={nameOf(order)} note={type(order)} /></button>,
                            quantity: order.quantity.toLocaleString('en-IN'), price: price(order), now: inr(quote(order)?.price), distance: <Distance order={order} price={quote(order)?.price} />,
                            held: held(order), expires: expiry(order), status: status(order), actions: actions(order),
                        }))} />
                ) : (
                    <ul className="pg-rows" aria-label="Pending orders">
                        {listed.map(order => (
                            <li key={order.id} data-open={open === order.id || undefined}>
                                <button type="button" aria-expanded={open === order.id} onClick={() => setOpen(open === order.id ? null : order.id)}>
                                    <Company symbol={order.symbol} name={nameOf(order)} note={type(order)} />
                                    <span className="pg-worth"><b>{describePrices(order)[0]}</b><small>{quote(order) ? `${pct(waitingFor(order, quote(order).price).percent)} away` : ''}</small></span>
                                    <ChevronDown aria-hidden="true" />
                                </button>
                                {open === order.id && (
                                    <div>
                                        <dl className="pg-figures">
                                            <div><dt>Quantity</dt><dd>{order.quantity.toLocaleString('en-IN')}</dd></div>
                                            <div><dt>Status</dt><dd>{status(order)}</dd></div>
                                            <div><dt>Waiting for</dt><dd>{price(order)}</dd></div>
                                            <div><dt>Current price</dt><dd>{inr(quote(order)?.price)}</dd></div>
                                            <div><dt>Distance</dt><dd><Distance order={order} price={quote(order)?.price} /></dd></div>
                                            <div><dt>Held</dt><dd>{held(order)}</dd></div>
                                            <div><dt>Expires</dt><dd>{expiry(order)}</dd></div>
                                        </dl>
                                        {linked(order) && <p className="mk-hint">Linked to the other half of its exit plan. When one fills, the other is cancelled.</p>}
                                        {actions(order)}
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            {width >= 760 && listed.some(linked) && <p className="mk-hint">The two orders of an exit plan share the same held shares. When one fills, the other is cancelled.</p>}
        </section>
    );
}

const STATUS = { FILLED: 'Filled', CANCELLED: 'Cancelled', REJECTED: 'Rejected', EXPIRED: 'Expired' };

export function PastOrders({ history, query, stocks, disabled, onQuery }) {
    const [ref, width] = useTextWidth(960);
    const nameOf = symbol => stocks.find(stock => stock.symbol === symbol)?.companyName ?? symbol;
    const page = by => onQuery({ ...query, page: query.page + by });
    return (
        <section className="mk-card pg-card mk-activity co-list" ref={ref} aria-labelledby="co-history">
            <header className="mk-panel-title">
                <h2 id="co-history">Past orders <span>{history?.totalElements ? history.totalElements.toLocaleString('en-IN') : ''}</span></h2>
                <Segment className="pg-scroll" label="Orders to show" value={query.status} onChange={status => onQuery({ status, page: 0 })}
                    options={[['COMPLETED', 'All'], ['FILLED', 'Filled'], ['CANCELLED', 'Cancelled'], ['REJECTED', 'Rejected'], ['EXPIRED', 'Expired']]} />
            </header>
            {!history ? <p className="mk-empty">Loading your orders…</p> : !history.items.length ? (
                <p className="mk-empty">{STATUS[query.status] ? `No ${STATUS[query.status].toLowerCase()} orders.` : 'Orders move here once they fill, expire or are cancelled.'}</p>
            ) : (
                <Records wide={width >= 700} lead="status" label="Past orders"
                    columns={[['name', 'Order'], ['quantity', 'Quantity'], ['price', 'Your price'], ['fill', 'Filled at'], ['status', 'Status'], ['time', 'Updated']]}
                    rows={history.items.map(order => {
                        const [main, terms] = describePrices(order);
                        const reason = rejectionText(order);
                        return {
                            id: order.id, name: <Company symbol={order.symbol} name={nameOf(order.symbol)} note={`${orderTypes[order.type]}${order.exitPlanId ? ', exit plan' : ''}`} />,
                            quantity: order.quantity.toLocaleString('en-IN'), price: <>{main}{terms && <small>{terms}</small>}</>,
                            fill: order.executionPrice == null ? '—' : inr(order.executionPrice),
                            status: <><b className="co-state" data-status={order.status}>{STATUS[order.status]}</b>{reason && <small>{reason}</small>}</>,
                            time: dateTime(order.completedAt ?? order.createdAt),
                        };
                    })} />
            )}
            {history?.totalPages > 1 && (
                <nav className="pg-pager" aria-label="Past order pages">
                    <button type="button" className="mk-tool" disabled={disabled || query.page === 0} onClick={() => page(-1)}><ChevronLeft aria-hidden="true" />Newer</button>
                    <span>Page {history.page + 1} of {history.totalPages}</span>
                    <button type="button" className="mk-tool" disabled={disabled || query.page + 1 >= history.totalPages} onClick={() => page(1)}>Older<ChevronRight aria-hidden="true" /></button>
                </nav>
            )}
        </section>
    );
}
