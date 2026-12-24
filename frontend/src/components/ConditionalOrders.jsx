import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { Notice } from './Feedback.jsx';
import OrderEditor from './OrderEditor.jsx';
import { ExpiryFields, PriceFields } from './OrderFields.jsx';
import { problemOf } from './OrderImpact.jsx';
import { CancelOrder, PastOrders, PendingOrders } from './OrderLists.jsx';
import OrderOutcome from './OrderOutcome.jsx';
import { useOrderPreviews } from './OrderPreview.jsx';
import OrderReview from './OrderReview.jsx';
import StockMark from './landing/StockMark.jsx';
import { Toast } from './MarketTrade.jsx';
import { PageHead } from './PageParts.jsx';
import PriceHistory from './PriceHistory.jsx';
import QuantityPicker from './QuantityPicker.jsx';
import { Price } from './overview/Markets.jsx';
import { useChartHistory } from '../hooks/useTradingDesk.js';
import {
    buildOrder, buildPreviews, conditionalOrdersApi, emptyOrderForm, isConnectivityFailure, isUncertain, newOrderId, orderChoices, orderTypes, rejectionText,
} from '../services/conditionalOrdersApi.js';
import { inr, parsePaise, validateQuantity } from '../utils/format.js';
import { tickOf } from '../utils/priceLevels.js';
import { moveLevel, PENDING_LIMIT, planLevels, priceFields, slotsFor, startFrom } from '../utils/planner.js';
import { impactOf, orderLimit, TICKET_TYPES } from '../utils/ticket.js';

const HISTORY_SIZE = 20;
const OUTCOME = { PENDING: 'waiting for its price', FILLED: 'filled', CANCELLED: 'cancelled', REJECTED: 'not accepted', EXPIRED: 'expired' };

function outcome(orders) {
    return orders.map(order => {
        const reason = rejectionText(order);
        return `${orderTypes[order.type]} for ${order.quantity} ${order.symbol}: ${OUTCOME[order.status]}${order.executionPrice == null ? '' : ` at ${inr(order.executionPrice)}`}${reason ? `. ${reason}` : '.'}`;
    }).join(' ');
}

export default function ConditionalOrders({
    token,
    stocks,
    portfolio,
    visible,
    onRefresh,
    onLogout,
    selectedSymbol,
    tradingPaused,
    backendReady = true,
    ref,
    view,
    onView,
    updatedAt,
    plan,
    tools,
}) {
    const [symbol, setSymbol] = useState('');
    const [type, setType] = useState('LIMIT_BUY');
    const [form, setForm] = useState(emptyOrderForm);
    const [orders, setOrders] = useState(null);
    const [historyQuery, setHistoryQuery] = useState({ status: 'COMPLETED', page: 0 });
    const [editing, setEditing] = useState(null);
    const [loading, setLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [retry, setRetry] = useState(null);
    const [retryCheckedMissing, setRetryCheckedMissing] = useState(false);
    const [loadError, setLoadError] = useState('');
    const sequence = useRef(0);
    const lock = useRef(false);
    const alive = useRef(true);
    const ordersRef = useRef(null);
    const historyQueryRef = useRef(historyQuery);
    const retryRef = useRef(null);
    const inFlightRef = useRef(false);
    const reportedRef = useRef(null);
    const [review, setReview] = useState(null);
    const [placing, setPlacing] = useState(null);
    const [note, setNote] = useState('');
    const [cancelling, setCancelling] = useState(null);

    const activeSymbol = stocks.some((stock) => stock.symbol === symbol)
        ? symbol
        : stocks.some((stock) => stock.symbol === selectedSymbol)
          ? selectedSymbol
          : stocks[0]?.symbol ?? '';
    const selected = stocks.find((stock) => stock.symbol === activeSymbol);
    const holding = portfolio.holdings.find((item) => item.symbol === activeSymbol);
    const pending = orders?.pending.items ?? [];
    const history = orders?.history;
    const previews = useOrderPreviews(
        token,
        buildPreviews(activeSymbol, type, form),
        `${selected?.price}|${portfolio.availableCash}|${holding?.quantity}|${holding?.availableQuantity}`,
        visible && backendReady && !placing
    );
    const chart = useChartHistory({ symbol: visible ? activeSymbol : '', range: view.range, interval: view.interval, updatedAt, backendReady });
    const changeForm = (patch) => setForm((current) => ({ ...current, ...patch }));
    const clearPrices = () => changeForm({
        limitPrice: '', stopPrice: '', takeProfitPrice: '', trailValue: '',
    });

    function choose(next) {
        // A price typed for one stock or type of order never carries into another.
        setNote('');
        setError('');
        if (next.symbol) setSymbol(next.symbol);
        if (next.type) setType(next.type);
        clearPrices();
    }

    useEffect(() => {
        // Another page asked to plan an order for one stock.
        if (!plan) return;
        setSymbol(plan.symbol);
        setType(plan.type);
        setForm({ ...emptyOrderForm, quantity: String(plan.quantity || 1) });
    }, [plan]);

    function report(changed, prefix = '') {
        const text = prefix + outcome(changed);
        reportedRef.current = { text, orders: changed };
        setMessage(text);
    }

    function updateRetry(next) {
        retryRef.current = next;
        setRetry(next);
        setRetryCheckedMissing(false);
    }

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
            sequence.current++;
        };
    }, []);

    const reload = useCallback(
        async (manual = false, force = false) => {
            if (!backendReady) {
                return;
            }
            const initial = ordersRef.current === null;
            if (!manual && !force && !initial && (inFlightRef.current || lock.current)) {
                return;
            }
            const version = ++sequence.current;
            inFlightRef.current = true;
            if (initial) setLoading(true);
            if (manual) setRefreshing(true);
            try {
                const wanted = historyQueryRef.current;
                const [pendingPage, historyPage] = await Promise.all([
                    conditionalOrdersApi.list(token, { status: 'PENDING', size: 50 }),
                    conditionalOrdersApi.list(token, { ...wanted, size: HISTORY_SIZE }),
                ]);
                const unverified = retryRef.current;
                let found = [];
                if (unverified) {
                    found = [...new Map([...pendingPage.items, ...historyPage.items]
                        .filter((order) => [order.id, order.exitPlanId].includes(unverified.body.id))
                        .map((order) => [order.id, order])).values()];
                    if (!found.length && manual) {
                        found = await conditionalOrdersApi.find(token, unverified);
                    }
                }
                if (alive.current && version === sequence.current) {
                    const data = { pending: pendingPage, history: historyPage };
                    ordersRef.current = data;
                    setOrders(data);
                    setLoadError('');
                    // A reported order can fill or expire later, so its message must not stay "PENDING".
                    const reported = reportedRef.current;
                    if (reported?.orders.some((order) => order.status === 'PENDING'
                        && !pendingPage.items.some((item) => item.id === order.id))) {
                        const latest = reported.orders.map((order) =>
                            [...pendingPage.items, ...historyPage.items].find((item) => item.id === order.id));
                        reportedRef.current = null;
                        setMessage((current) => current !== reported.text ? current
                            : latest.every(Boolean) ? outcome(latest) : '');
                    }
                    if (unverified && retryRef.current === unverified) {
                        if (found.length) {
                            updateRetry(null);
                            setError('');
                            report(found, 'Verified: ');
                            clearPrices();
                        } else if (manual) {
                            setRetryCheckedMissing(true);
                            setError('');
                            setMessage(
                                'The simulator has no order for this request. Retry the same request safely or dismiss this warning.'
                            );
                        }
                    }
                }
            } catch (failure) {
                if (alive.current && version === sequence.current) {
                    if (failure.status === 401) {
                        onLogout('Your session expired. Review conditional orders after signing in.');
                    } else if (initial || manual) {
                        setLoadError(failure.message);
                    }
                }
            } finally {
                inFlightRef.current = false;
                if (alive.current && version === sequence.current) {
                    if (initial) setLoading(false);
                    if (manual) setRefreshing(false);
                }
            }
        },
        [token, onLogout, backendReady]
    );

    useEffect(() => {
        if (visible && backendReady) reload(false);
    }, [visible, stocks, backendReady, reload]);

    function showHistory(next) {
        historyQueryRef.current = next;
        setHistoryQuery(next);
        reload(false, true);
    }

    async function mutate(action, draft = null, keepForm = false) {
        if (!backendReady || lock.current) return { error: 'Another request is still running. Try again in a moment.' };
        lock.current = true;
        setWorking(true);
        setError('');
        setMessage('');
        let hitConnectivity = false;
        let answer = {};
        try {
            const result = await action();
            if (!alive.current) return answer;
            const changed = result.takeProfit ? [result.takeProfit, result.stopLoss] : [result];
            updateRetry(null);
            if (changed.some((order) => order.status === 'REJECTED')) setError(outcome(changed));
            else report(changed);
            if (draft && !keepForm) clearPrices();
            answer = { orders: changed };
        } catch (failure) {
            if (!alive.current) return answer;
            if (failure.status === 401) {
                onLogout('Session expired. Review conditional orders before submitting again.');
                return answer;
            }
            hitConnectivity = isConnectivityFailure(failure);
            answer = { error: failure.message, uncertain: isUncertain(failure) };
            if (draft && isUncertain(failure)) {
                updateRetry(draft);
                setError(
                    'Order outcome unknown. Check status or retry this same request ID only.'
                );
            } else {
                // A rate-limited retry says nothing about whether the first attempt was accepted.
                if (draft && [400, 404, 409].includes(failure.status)) updateRetry(null);
                setError(
                    failure.message +
                        (isUncertain(failure) ? ' Refresh to verify the result.' : '')
                );
            }
        } finally {
            lock.current = false;
            if (alive.current) {
                if (!hitConnectivity) {
                    await reload(false, true);
                    await onRefresh();
                }
                if (alive.current) setWorking(false);
            }
        }
        return answer;
    }

    // Market & Trade places and changes orders here, so there is one lock and one unverified request.
    useImperativeHandle(ref, () => ({
        place: draft => {
            if (retryRef.current) return { error: 'An earlier order is not confirmed yet.', uncertain: true };
            if (tradingPaused) return { error: 'Trading is paused until your account is up to date.' };
            return mutate(() => conditionalOrdersApi.create(token, draft), draft, true);
        },
        cancel: id => mutate(() => conditionalOrdersApi.cancel(token, id)),
        modify: (order, change) => mutate(() => conditionalOrdersApi.modify(token, order.id, change)),
    }));

    const buying = type === 'LIMIT_BUY';
    const ticket = { symbol: activeSymbol, side: buying ? 'buy' : 'sell', type: type.startsWith('LIMIT') ? 'LIMIT' : type, form };
    const valid = validateQuantity(form.quantity);
    const quantity = valid ? Number(form.quantity) : 0;
    const owned = holding?.quantity ?? 0;
    const sellable = holding?.availableQuantity ?? 0;
    const price = selected?.price ?? 0;
    const impact = impactOf({ draft: ticket, quantity, price, portfolio, owned, sellable, previews: previews.previews });
    // Each leg of an exit plan must still be waiting for its price.
    const planInvalid = type === 'EXIT_PLAN' && Boolean(previews.previews?.some(item => item.priceBasis === 'CURRENT_QUOTE'));
    const check = buildOrder('check', activeSymbol, type, form);
    const complete = priceFields(type).every(field => String(form[field]).trim()) && (form.timeInForce !== 'GTD' || form.expiresAt);
    const waiting = orders?.pending.totalElements ?? 0;
    const full = waiting + slotsFor(type) > PENDING_LIMIT;
    const problem = !selected ? 'Choose a stock.' : form.quantity === '' ? 'Enter how many shares you want.'
        : problemOf({ draft: ticket, stock: selected, valid, quantity, impact, owned, sellable, previews: previews.previews, planInvalid })
            || (full ? `You can have ${PENDING_LIMIT} orders waiting at once${type === 'EXIT_PLAN' ? ', and an exit plan uses two' : ''}. Cancel one to make room.` : '')
            || (complete && check.error) || '';
    const limitPrice = buying ? parsePaise(form.limitPrice) : null;
    const most = orderLimit({ side: ticket.side, price: limitPrice || parsePaise(price) || 0n, cash: parsePaise(portfolio.availableCash), sellable });
    const disabled = !backendReady || tradingPaused || working || orders === null || !!loadError || !!retry;
    const cancelDisabled = !backendReady || working || orders === null || !!loadError;

    const tick = tickOf(selected);
    const drawn = planLevels(type, form, price, tick);
    const levels = [
        ...(holding ? [{ key: 'cost', label: 'Average cost', price: holding.averagePrice, tone: 'cost' }] : []),
        ...drawn.map(level => ({ ...level, tick, onMove: disabled ? undefined : next => changeForm(moveLevel(level.key, form, price, Number(next), tick)) })),
    ];
    // Selling above the average cost is a gain and below it is a loss, so the shading starts there.
    const zones = holding && !buying ? drawn.filter(level => level.key !== 'limitPrice' || type === 'LIMIT_SELL')
        .map(level => ({ key: level.key, from: holding.averagePrice, to: level.price, tone: level.price >= holding.averagePrice ? 'gain' : 'loss' })) : [];
    const simple = useMemo(() => ({ ...view, mode: 'simple' }), [view]);

    function submit(event) {
        event.preventDefault();
        if (disabled || lock.current || loading || problem) return;
        let draft;
        try {
            draft = buildOrder(newOrderId(), activeSymbol, type, form);
        } catch {
            setError('Order creation requires localhost or a secure HTTPS connection.');
            return;
        }
        if (draft.error) {
            setMessage('');
            setError(draft.error);
            return;
        }
        setError('');
        setNote('');
        setReview({ kind: type, order: draft, side: ticket.side, symbol: activeSymbol, quantity, price, reviewedAt: performance.now() });
    }

    async function confirm() {
        if (placing || disabled) return;
        setNote('');
        setPlacing({ impact, previews: previews.previews });
        const answer = await mutate(() => conditionalOrdersApi.create(token, review.order), review.order);
        if (!alive.current) return;
        setPlacing(null);
        if (answer.error && !answer.uncertain) {
            setError('');
            setNote(answer.error);
        } else setReview(null);
    }

    if (!visible) return null;
    const nameOf = item => stocks.find(stock => stock.symbol === item)?.companyName ?? item;
    const paused = !backendReady ? 'Orders are paused until TradeFlow reconnects.'
        : retry ? 'An earlier order is not confirmed yet. Check it above first.'
            : tradingPaused ? 'Orders are paused until your account is up to date.' : '';

    return (
        <div className="mk pg">
            <PageHead title="Conditional Orders" text="Choose your price. The simulator watches it for you." tools={tools} />
            <Notice error>{loadError}</Notice>
            {retry && (
                <div className="co-retry" role="alert">
                    <p><b>We could not confirm your last order.</b> {orderChoices[retry.type]} for {retry.body.quantity} {retry.body.symbol}. Check it before you place another.</p>
                    <div>
                        <button type="button" className="ov-button" disabled={!backendReady || working || refreshing} onClick={() => reload(true)}>{refreshing ? 'Checking…' : 'Check status'}</button>
                        <button type="button" className="ov-button" disabled={!backendReady || working || tradingPaused} onClick={() => mutate(() => conditionalOrdersApi.create(token, retry), retry)}>Retry same request</button>
                        {retryCheckedMissing && <button type="button" className="ov-button" disabled={working || refreshing} onClick={() => { updateRetry(null); setError(''); setMessage(''); }}>Dismiss</button>}
                    </div>
                </div>
            )}
            <dl className="pg-strip" data-count="4">
                <div><dt>Available cash</dt><dd>{inr(portfolio.availableCash)}</dd></div>
                <div><dt>Reserved cash</dt><dd>{inr(portfolio.reservedCash)}</dd></div>
                <div><dt>Pending orders</dt><dd>{orders ? waiting : '—'}</dd></div>
                <div><dt>Room for more</dt><dd>{orders ? <>{Math.max(0, PENDING_LIMIT - waiting)}<small>of {PENDING_LIMIT}</small></> : '—'}</dd></div>
            </dl>
            {selected && (
                <div className="co-layout">
                    <PriceHistory key={activeSymbol} stock={selected} chart={chart} view={simple} onChange={onView} backendReady={backendReady} levels={levels} zones={zones}>
                        <div className="co-subject">
                            <StockMark symbol={activeSymbol} />
                            <span className="ov-company"><b>{selected.companyName}</b><small>{activeSymbol} · Simulated price</small></span>
                            <Price key={activeSymbol} value={price} />
                            <span className="co-own">{owned ? <>You own <b>{owned.toLocaleString('en-IN')}</b>{sellable < owned && `, ${sellable.toLocaleString('en-IN')} available`}</> : 'You don’t own this stock'}</span>
                        </div>
                        <div className="co-start">
                            <span>{drawn.length ? 'Drag a marker, type a price, or start again from' : 'Place your price on the chart, starting from'}</span>
                            {[1, 2, 5, 10].map(size => <button type="button" key={size} disabled={disabled} onClick={() => changeForm(startFrom(type, price, size, tick))}>{size}% away</button>)}
                        </div>
                    </PriceHistory>
                    <form className="mk-card pg-card co-form mk-ticket" onSubmit={submit} noValidate>
                        <header className="mk-panel-title"><h2>Plan an order</h2></header>
                        <label className="mk-field"><span>Stock</span>
                            <select value={activeSymbol} disabled={working} onChange={event => choose({ symbol: event.target.value })}>
                                {stocks.map(stock => <option key={stock.symbol} value={stock.symbol}>{stock.companyName} ({stock.symbol})</option>)}
                            </select>
                        </label>
                        <div className="mk-field">
                            <span id="co-types">Order type</span>
                            <div className="co-types" role="group" aria-labelledby="co-types">
                                {Object.keys(orderChoices).map(key => (
                                    <button type="button" key={key} aria-pressed={type === key} disabled={working} onClick={() => key !== type && choose({ type: key })}>{SHORT[key]}</button>
                                ))}
                            </div>
                            <small>{type === 'LIMIT_BUY' ? 'Buy when the price falls to your limit, or lower.' : type === 'LIMIT_SELL' ? 'Sell when the price rises to your limit, or higher.' : TICKET_TYPES[type][2]}</small>
                        </div>
                        <QuantityPicker id="co-quantity" value={form.quantity} most={most} disabled={working} problem={problem ? 'co-problem' : undefined} onChange={next => changeForm({ quantity: next })} />
                        <div className="mk-terms">
                            <PriceFields type={type} form={form} disabled={working} quote={price} onChange={changeForm} />
                            <ExpiryFields form={form} disabled={working} onChange={changeForm} />
                        </div>
                        {problem && <p className="mk-error" id="co-problem" role="alert">{problem}</p>}
                        {paused && <p className="mk-hint" role="status">{paused}</p>}
                        <button type="submit" className="mk-submit" data-side={ticket.side} disabled={disabled || Boolean(problem) || !complete}>{working ? 'Working…' : <>Review order <ArrowRight aria-hidden="true" /></>}</button>
                        <p className="mk-safe">Nothing is placed until you confirm it in the next step.</p>
                    </form>
                    <OrderOutcome {...{ type, impact, quantity, problem }} stock={selected} levels={drawn} preview={previews} />
                </div>
            )}
            {orders ? (
                <PendingOrders orders={pending} stocks={stocks} watching={backendReady && !tradingPaused} disabled={disabled} cancelDisabled={cancelDisabled}
                    onEdit={setEditing} onCancel={setCancelling} onPick={next => next !== activeSymbol && choose({ symbol: next })} />
            ) : !loadError && <div className="ov-bone pg-bone-head" role="status" aria-label="Loading your orders" />}
            {(orders || !loadError) && <PastOrders history={history} query={historyQuery} stocks={stocks} disabled={cancelDisabled} onQuery={showHistory} />}

            {review && selected && (
                <OrderReview stock={stocks.find(stock => stock.symbol === review.symbol) ?? selected} draft={ticket} reviewed={review} list="Pending orders" previews={previews.previews}
                    {...{ portfolio, placing, impact, note, sellable }} waitingForPreview={!previews.previews && !previews.error}
                    disabled={disabled || (!placing && Boolean(problem))} onConfirm={confirm} onClose={() => { setReview(null); setNote(''); }} />
            )}
            {editing && (
                <OrderEditor key={editing.id} order={editing} stock={stocks.find(stock => stock.symbol === editing.symbol)} disabled={cancelDisabled || tradingPaused} onClose={() => setEditing(null)}
                    onSave={(order, change) => mutate(() => conditionalOrdersApi.modify(token, order.id, change))} />
            )}
            {cancelling && (
                <CancelOrder order={cancelling} name={nameOf(cancelling.symbol)} disabled={cancelDisabled} onClose={() => setCancelling(null)}
                    onConfirm={() => { const { id } = cancelling; setCancelling(null); mutate(() => conditionalOrdersApi.cancel(token, id)); }} />
            )}
            <div className="mk-toasts">
                {error && <Toast text={error} error onClose={() => setError('')} />}
                {message && <Toast text={message} onClose={() => setMessage('')} />}
            </div>
        </div>
    );
}

const SHORT = { LIMIT_BUY: 'Limit buy', LIMIT_SELL: 'Limit sell', STOP_LOSS: 'Stop-loss', STOP_LIMIT: 'Stop-limit', TRAILING_STOP: 'Trailing stop', EXIT_PLAN: 'Exit plan' };
