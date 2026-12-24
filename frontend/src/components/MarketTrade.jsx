import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, List, X } from 'lucide-react';

import DeskGuide from './DeskGuide.jsx';
import MarketWatch from './MarketWatch.jsx';
import OrderTicket from './OrderTicket.jsx';
import PositionPanel from './PositionPanel.jsx';
import PriceHistory from './PriceHistory.jsx';
import StockHeader from './StockHeader.jsx';
import TradingActivity from './TradingActivity.jsx';
import useMedia from '../hooks/useMedia.js';
import { useRecentPrices } from '../hooks/useOverview.js';
import { RANGES, useChartHistory, useWaitingOrders, useWatchActions } from '../hooks/useTradingDesk.js';
import { orderChoices, orderTypes, rejectionText } from '../services/conditionalOrdersApi.js';
import { movementOf } from '../utils/chartView.js';
import { changeDraft, newDraft } from '../utils/ticket.js';
import { inr } from '../utils/format.js';

/** The view switch and guide sit in the top bar when it has room, and on the page when it does not. */
export const NAV_TOOLS = '(min-width: 1360px)';

export function MarketTools({ mode, onMode, navigate }) {
    return (
        <div className="mk-tools">
            <div className="ov-segment" role="group" aria-label="Trading view">
                {[['simple', 'Simple'], ['advanced', 'Advanced']].map(([key, label]) => (
                    <button type="button" key={key} aria-pressed={mode === key} onClick={() => onMode(key)}
                        title={key === 'simple' ? 'The essentials for placing a trade' : 'Indicators, chart controls and every order type'}>{label}</button>
                ))}
            </div>
            <DeskGuide page="market" navigate={navigate} />
        </div>
    );
}

/** Keeps focus and scrolling inside a panel that slides over the page. */
function useSheet(open, onClose) {
    const panel = useRef(null);
    const closeButton = useRef(null);
    const close = useRef(onClose);
    close.current = onClose;
    useLayoutEffect(() => {
        if (!open) return undefined;
        const opener = document.activeElement;
        const element = panel.current;
        const { style } = document.body;
        const previous = [style.overflow, style.paddingRight];
        style.paddingRight = `${window.innerWidth - document.documentElement.clientWidth}px`;
        style.overflow = 'hidden';
        closeButton.current?.focus({ preventScroll: true });

        function onKey(event) {
            if (document.querySelector('dialog[open]')) return;
            if (event.key === 'Escape') close.current();
            if (event.key !== 'Tab') return;
            const stops = [...element.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].filter(item => item.offsetParent);
            const edge = event.shiftKey ? stops[0] : stops.at(-1);
            if (document.activeElement === edge || !element.contains(document.activeElement)) {
                event.preventDefault();
                (event.shiftKey ? stops.at(-1) : stops[0]).focus();
            }
        }
        // An on-screen keyboard covers the page without resizing it, so lift the panel above it.
        const screen = window.visualViewport;
        function lift() {
            const covered = screen.scale > 1.05 ? 0 : Math.max(0, window.innerHeight - screen.height - screen.offsetTop);
            element.style.setProperty('--keyboard', `${covered}px`);
        }
        document.addEventListener('keydown', onKey);
        screen?.addEventListener('resize', lift);
        return () => {
            document.removeEventListener('keydown', onKey);
            screen?.removeEventListener('resize', lift);
            element.style.removeProperty('--keyboard');
            [style.overflow, style.paddingRight] = previous;
            if (opener?.isConnected) opener.focus({ preventScroll: true });
        };
    }, [open]);
    return { panel, closeButton };
}

export function Toast({ text, error, action, onClose }) {
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        if (error) return undefined;
        const timer = setTimeout(() => close.current(), 7000);
        return () => clearTimeout(timer);
    }, [text, error]);
    return (
        <div className="mk-toast" data-error={error || undefined} role={error ? 'alert' : 'status'}>
            <p>{text}{action && <button type="button" onClick={action.run}>{action.label} <ArrowRight aria-hidden="true" /></button>}</p>
            <button type="button" aria-label="Dismiss message" onClick={onClose}><X aria-hidden="true" /></button>
        </div>
    );
}

export function MarketSkeleton() {
    return (
        <div className="mk" role="status" aria-label="Loading the market">
            <div className="mk-side mk-watch ov-bone" /><div className="mk-main"><div className="ov-bone" /><div className="ov-bone mk-plot" /></div><div className="mk-order ov-bone" />
        </div>
    );
}

export default function MarketTrade({
    token, stocks, symbol, portfolio, history, watchlist, order, desk, view, onView, updatedAt, loading, stale, backendReady,
    message, error, onClearMessage, onClearError, onRefresh, onQuoteMoved, onSelect, onNavigate, onLogout, startSide,
}) {
    const columns = useMedia('(min-width: 1220px)');
    const sideTicket = useMedia('(min-width: 900px)');
    const navTools = useMedia(NAV_TOOLS);
    const [sheet, setSheet] = useState(startSide && !sideTicket ? 'ticket' : null);
    const [expanded, setExpanded] = useState(false);
    const [draft, setDraft] = useState(() => newDraft(symbol, startSide));
    const [reviewAsked, setReviewAsked] = useState(null);
    const [note, setNote] = useState(null);
    const notify = useCallback((text, failed = false, action = null) => setNote({ text, error: failed, action }), []);

    const stock = stocks.find(item => item.symbol === symbol);
    const range = RANGES.find(item => item.key === view.range);
    const chart = useChartHistory({ symbol, range: view.range, interval: view.interval, updatedAt, backendReady });
    const recent = useRecentPrices(stocks, backendReady);
    const waiting = useWaitingOrders({ token, updatedAt, backendReady, onLogout });
    const watch = useWatchActions({ token, watchlist, backendReady, onLogout, notify });
    // Each stock starts its own order, on the side already chosen.
    const current = draft.symbol === symbol ? draft : newDraft(symbol, draft.side);
    const advanced = view.mode === 'advanced';
    const { busy, pending } = order;

    const watchSheet = !columns && sheet === 'watch';
    const ticketSheet = !sideTicket && sheet === 'ticket';
    const closeSheet = () => setSheet(null);
    const watchPanel = useSheet(watchSheet, closeSheet);
    const ticketPanel = useSheet(ticketSheet, closeSheet);

    useEffect(() => {
        // A filled order closes its panel, so the updated account can be seen.
        if (message) setSheet(null);
    }, [message]);

    function openTicket(change, focus = true) {
        setDraft(change);
        if (!sideTicket) setSheet('ticket');
        else if (focus) requestAnimationFrame(() => document.getElementById('mk-quantity')?.focus());
    }
    function pick(next, trade = false) {
        if (next !== symbol) onSelect(next);
        setSheet(null);
        if (trade) openTicket(next === symbol ? current : newDraft(next));
    }
    function sell(holding, quantity, reviewNow) {
        order.dismissRepriced();
        if (holding.symbol !== symbol) onSelect(holding.symbol);
        openTicket(changeDraft(newDraft(holding.symbol), { side: 'sell', form: { quantity: String(quantity) } }), !reviewNow);
        if (reviewNow) setReviewAsked(holding.symbol);
    }
    const unconfirmed = (text) => notify(text, true, { label: 'Open Conditional orders', run: () => onNavigate('conditional') });

    /** Places a waiting order. Returns the reason when it was not placed. */
    async function place(request, kind) {
        const { orders, error: failure, uncertain } = await desk.current.place(request);
        if (uncertain) {
            unconfirmed('TradeFlow could not confirm this order. Check it before you place another one.');
            setSheet(null);
            return '';
        }
        if (!orders) return failure ?? 'The order was not placed. Try again.';
        const rejected = orders.find(item => item.status === 'REJECTED');
        if (rejected) return rejectionText(rejected) ?? 'The simulator could not accept this order.';
        const [first] = orders;
        const label = orderChoices[kind];
        notify(orders.every(item => item.status === 'FILLED')
            ? `${label} filled: ${first.quantity} ${first.symbol} at ${inr(first.executionPrice)} per share.`
            : `${label} placed for ${first.quantity} ${first.symbol}. It is waiting for its price.`);
        setSheet(null);
        return '';
    }
    async function manage(action, done) {
        const { orders, error: failure, uncertain } = await action;
        if (orders) {
            const rejected = orders.find(item => item.status === 'REJECTED');
            if (rejected) notify(rejectionText(rejected), true);
            else notify(done(orders[0]));
        } else if (failure) {
            notify(uncertain ? 'TradeFlow could not confirm this change. Check the order before trying again.' : failure, true);
        }
    }
    const nameOf = item => `${item.symbol} ${orderTypes[item.type].toLowerCase()}`;

    if (!stock) return <p className="mk-empty">Stock prices are unavailable right now. Use Refresh to try again.</p>;

    const paused = !backendReady ? { text: 'Trading is paused until TradeFlow reconnects.' }
        : stale ? { text: 'Trading is paused until your account is up to date.' }
            : pending && !busy ? { text: 'An earlier order is not confirmed yet. Check its receipt at the top of the page first.' } : null;
    const holding = portfolio.holdings.find(item => item.symbol === symbol);
    const tradingOff = busy || Boolean(paused);
    const hideWatch = columns && expanded;
    const position = <PositionPanel stock={stock} holding={holding} disabled={tradingOff}
        onSell={() => sell(holding, Math.max(1, Math.floor(holding.availableQuantity / 2)))} onClosePosition={() => sell(holding, holding.availableQuantity, true)} />;
    const sheetProps = (open, label) => (open ? { role: 'dialog', 'aria-modal': true, 'aria-labelledby': label } : { role: 'region', 'aria-labelledby': label });

    return (
        <div className="mk" data-expanded={hideWatch || undefined} data-mode={view.mode}>
            {!navTools && (
                <div className="mk-bar">
                    <MarketTools mode={view.mode} onMode={mode => onView({ mode })} navigate={onNavigate} />
                    {!columns && <button type="button" className="ov-button" onClick={() => setSheet('watch')}><List aria-hidden="true" />All stocks</button>}
                </div>
            )}
            {!hideWatch && (
                <aside className="mk-card mk-side mk-watch" ref={watchPanel.panel} data-open={watchSheet || undefined} inert={!columns && !watchSheet} {...sheetProps(watchSheet, 'mk-watch')}>
                    <MarketWatch {...{ stocks, watch, recent, updatedAt, onRefresh, onNavigate }} selected={symbol} portfolio={portfolio}
                        refreshing={loading} canRefresh={!loading && !busy && backendReady} closeButton={watchPanel.closeButton} onClose={columns ? null : closeSheet}
                        onSelect={pick} onTrade={() => pick(symbol, true)} />
                </aside>
            )}
            <div className="mk-main">
                <StockHeader stock={stock} rangeName={range.name} movement={movementOf(chart.data, stock.price, range.seconds)} watch={watch}
                    canExpand={columns} expanded={expanded} onExpand={() => setExpanded(!expanded)} onPickStock={columns ? null : () => setSheet('watch')} />
                <PriceHistory stock={stock} chart={chart} view={view} onChange={onView} backendReady={backendReady} />
                {!sideTicket && (
                    <>
                        <dl className="mk-funds">
                            <div><dt>Available cash</dt><dd>{inr(portfolio.availableCash)}</dd></div>
                            <div><dt>{stock.symbol} shares</dt><dd>{(holding?.quantity ?? 0).toLocaleString('en-IN')}</dd></div>
                        </dl>
                        {holding && position}
                    </>
                )}
                <TradingActivity {...{ stock, stocks, portfolio, history, waiting, watch, onNavigate }} disabled={tradingOff} cancelDisabled={busy || !backendReady}
                    onSelect={pick} onClosePosition={item => sell(item, item.availableQuantity, true)}
                    onCancel={item => manage(desk.current.cancel(item.id), () => `${nameOf(item)} cancelled.`)}
                    onModify={(item, change) => manage(desk.current.modify(item, change), latest => (latest.status === 'FILLED' ? `${nameOf(item)} filled at ${inr(latest.executionPrice)}.` : `${nameOf(item)} updated.`))} />
            </div>
            <div className="mk-order">
                <section className="mk-card mk-ticket-card" ref={ticketPanel.panel} data-open={ticketSheet || undefined} inert={!sideTicket && !ticketSheet} {...sheetProps(ticketSheet, 'mk-ticket')}>
                    <OrderTicket key={symbol} {...{ token, stock, portfolio, advanced, busy, paused, reviewAsked, onNavigate, onQuoteMoved }} draft={current} onDraft={setDraft}
                        repriced={order.repriced} closeButton={ticketPanel.closeButton} onClose={sideTicket ? null : closeSheet}
                        onTrade={order.execute} onPlace={place} onDismissRepriced={order.dismissRepriced} onReviewHandled={() => setReviewAsked(null)} />
                </section>
                {sideTicket && position}
            </div>
            {!columns && <div className="mk-veil" data-open={watchSheet || ticketSheet} onClick={closeSheet} aria-hidden="true" />}
            {!sideTicket && (
                <div className="mk-buttons" role="group" aria-label={`Trade ${stock.companyName}`} inert={Boolean(sheet)}>
                    <button type="button" className="mk-submit" data-side="buy" onClick={() => openTicket(changeDraft(current, { side: 'buy' }))}>Buy</button>
                    <button type="button" className="mk-submit" data-side="sell" onClick={() => openTicket(changeDraft(current, { side: 'sell' }))}>Sell</button>
                </div>
            )}
            <div className="mk-toasts">
                {error && <Toast text={error} error onClose={onClearError} />}
                {message && <Toast text={message} onClose={onClearMessage} />}
                {note && <Toast {...note} onClose={() => setNote(null)} />}
            </div>
        </div>
    );
}
