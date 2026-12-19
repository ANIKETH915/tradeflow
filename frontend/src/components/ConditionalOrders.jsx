import { useCallback, useEffect, useRef, useState } from 'react';
import {
    CheckCircle2,
    Clock,
    Info,
    RefreshCw,
    SlidersHorizontal,
    XCircle,
} from 'lucide-react';

import ScrollableTable from './ScrollableTable.jsx';
import { Loading, Notice } from './Feedback.jsx';
import {
    buildOrder,
    conditionalOrdersApi,
    isConnectivityFailure,
    isUncertain,
    newOrderId,
    orderTypes,
} from '../services/conditionalOrdersApi.js';
import { dateTime, inr, multiplyPaise, paiseToNumber } from '../utils/format.js';

const TYPE_DESCRIPTIONS = {
    LIMIT_BUY: 'Buys automatically when the simulated quote reaches or falls below your target.',
    LIMIT_SELL: 'Sells automatically when the simulated quote reaches or rises above your target.',
    STOP_LOSS: 'Sells automatically when the simulated quote falls to or below your stop price.',
};

function statusBadgeClass(status) {
    if (status === 'FILLED') {
        return 'border-gain/35 bg-gain/12 text-gain';
    }
    if (status === 'REJECTED') {
        return 'border-loss/35 bg-loss/12 text-loss';
    }
    if (status === 'PENDING') {
        return 'border-action/35 bg-action/12 text-action';
    }
    return 'border-rule bg-raised text-secondary';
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
}) {
    const [symbol, setSymbol] = useState('');
    const [type, setType] = useState('LIMIT_BUY');
    const [quantity, setQuantity] = useState('1');
    const [target, setTarget] = useState('');
    const [orders, setOrders] = useState(null);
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
    const retryRef = useRef(null);
    const inFlightRef = useRef(false);

    const activeSymbol = stocks.some((stock) => stock.symbol === symbol)
        ? symbol
        : stocks.some((stock) => stock.symbol === selectedSymbol)
          ? selectedSymbol
          : stocks[0]?.symbol ?? '';
    const selected = stocks.find((stock) => stock.symbol === activeSymbol);
    const shares = portfolio.holdings.find((item) => item.symbol === activeSymbol)?.quantity ?? 0;
    const pending = orders?.filter((order) => order.status === 'PENDING') ?? [];
    const closed = orders?.filter((order) => order.status !== 'PENDING') ?? [];

    const estimatedPaise = multiplyPaise(target, quantity);
    const estimatedTotal =
        estimatedPaise != null && estimatedPaise > 0n ? paiseToNumber(estimatedPaise) : null;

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
                const data = await conditionalOrdersApi.list(token);
                if (!Array.isArray(data)) {
                    throw new Error('Unexpected orders response.');
                }
                if (alive.current && version === sequence.current) {
                    ordersRef.current = data;
                    setOrders(data);
                    setLoadError('');
                    if (retryRef.current) {
                        const found = data.find((order) => order.id === retryRef.current.id);
                        if (found) {
                            updateRetry(null);
                            setError('');
                            setMessage(
                                `Verified ${found.symbol} · ${found.status}${
                                    found.rejectionReason ? ` — ${found.rejectionReason}` : ''
                                }.`
                            );
                            setTarget('');
                        } else if (manual) {
                            setRetryCheckedMissing(true);
                            setError('');
                            setMessage(
                                'Order ID not found in recent orders. Retry the same request safely or dismiss this warning.'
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

    async function mutate(action, draft = null) {
        if (!backendReady || lock.current) return;
        lock.current = true;
        setWorking(true);
        setError('');
        setMessage('');
        let hitConnectivity = false;
        try {
            const result = await action();
            if (!alive.current) return;
            if (!result?.id || !['PENDING', 'FILLED', 'REJECTED', 'CANCELLED'].includes(result.status)) {
                throw new Error('Unexpected order response.');
            }
            updateRetry(null);
            setMessage(
                `${result.symbol} · ${result.status}${
                    result.rejectionReason ? ` — ${result.rejectionReason}` : ''
                }`
            );
            if (draft) setTarget('');
        } catch (failure) {
            if (!alive.current) return;
            if (failure.status === 401) {
                onLogout('Session expired. Review conditional orders before submitting again.');
                return;
            }
            hitConnectivity = isConnectivityFailure(failure);
            if (draft && isUncertain(failure)) {
                updateRetry(draft);
                setError(
                    'Order outcome unknown. Check status or retry this same request ID only.'
                );
            } else {
                if (draft && !isUncertain(failure)) updateRetry(null);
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
    }

    function submit(event) {
        event.preventDefault();
        if (!backendReady || tradingPaused || lock.current || retry || loading || !orders || loadError) return;
        let draft;
        try {
            draft = buildOrder(newOrderId(), activeSymbol, type, quantity, target);
        } catch {
            setError('Order creation requires localhost or a secure HTTPS connection.');
            return;
        }
        if (!draft) {
            setError('Enter a valid whole-share quantity and positive price (up to two decimals).');
            return;
        }
        mutate(() => conditionalOrdersApi.create(token, draft), draft);
    }

    const disabled = !backendReady || tradingPaused || working || orders === null || !!loadError || !!retry;
    const cancelDisabled = !backendReady || working || orders === null || !!loadError;

    return (
        <div hidden={!visible}>
            <div className="flex min-w-0 flex-col gap-5">
                {/* Compact Header + Summary Strip */}
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                            Conditional orders
                        </h1>
                        <p className="mt-0.5 text-xs text-secondary sm:text-sm">
                            Set automated limit buy, limit sell, and stop-loss triggers on simulated
                            quotes.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center divide-x divide-rule rounded-lg border border-rule bg-panel text-xs tabular-nums">
                            <span className="px-3 py-2 text-secondary">
                                <strong className="font-semibold text-ink">{pending.length}</strong>{' '}
                                / 50 pending
                            </span>
                            <span className="px-3 py-2 text-secondary">
                                Cash{' '}
                                <strong className="font-semibold text-ink">
                                    {inr(portfolio.cashBalance)}
                                </strong>
                            </span>
                        </div>

                        <button
                            type="button"
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-raised disabled:opacity-50"
                            disabled={!backendReady || working || loading || refreshing}
                            onClick={() => reload(true)}
                        >
                            <RefreshCw
                                size={14}
                                className={refreshing ? 'spin' : ''}
                                aria-hidden="true"
                            />
                            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
                        </button>
                    </div>
                </div>

                <Notice error>{error || loadError}</Notice>
                <Notice>{message}</Notice>

                {retry && (
                    <div
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-loss/40 bg-loss/10 px-4 py-3 text-sm text-ink"
                        role="alert"
                    >
                        <span>
                            Unverified request: <strong>{retry.symbol}</strong> ·{' '}
                            {orderTypes[retry.type]}.
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                className="inline-flex min-h-9 items-center rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-semibold text-ink hover:bg-raised disabled:opacity-50"
                                disabled={!backendReady || working || refreshing}
                                onClick={() => reload(true)}
                            >
                                Check status
                            </button>
                            <button
                                type="button"
                                className="inline-flex min-h-9 items-center rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-semibold text-ink hover:bg-raised disabled:opacity-50"
                                disabled={!backendReady || working || tradingPaused}
                                onClick={() =>
                                    mutate(() => conditionalOrdersApi.create(token, retry), retry)
                                }
                            >
                                Retry same request
                            </button>
                            {retryCheckedMissing && (
                                <button
                                    type="button"
                                    className="inline-flex min-h-9 items-center rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-medium text-ink hover:bg-raised disabled:opacity-50"
                                    disabled={working || refreshing}
                                    onClick={() => {
                                        updateRetry(null);
                                        setError('');
                                        setMessage('');
                                    }}
                                >
                                    Dismiss
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* Balanced Two-Column Workspace */}
                <div className="grid min-w-0 grid-cols-1 items-start gap-5 min-[1080px]:grid-cols-[minmax(330px,0.9fr)_minmax(0,1.45fr)]">
                    {/* Left: Create Conditional Order Form */}
                    <section className="panel min-w-0 overflow-hidden rounded-xl border border-rule bg-panel">
                        <div className="flex items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                            <div className="flex items-center gap-2">
                                <SlidersHorizontal
                                    size={15}
                                    className="text-action"
                                    aria-hidden="true"
                                />
                                <h2 className="text-sm font-semibold tracking-tight text-ink">
                                    Create conditional order
                                </h2>
                            </div>
                            <span className="rounded border border-rule bg-raised px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-secondary">
                                Paper
                            </span>
                        </div>

                        <form className="grid min-w-0 gap-4 p-5" onSubmit={submit}>
                            <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
                                <span>Instrument</span>
                                <select
                                    value={activeSymbol}
                                    onChange={(event) => setSymbol(event.target.value)}
                                    disabled={disabled}
                                    required
                                    className="min-h-10 w-full rounded-lg border border-rule bg-canvas px-3 text-sm font-medium text-ink"
                                >
                                    {stocks.map((stock) => (
                                        <option key={stock.symbol} value={stock.symbol}>
                                            {stock.symbol} · {stock.companyName}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <div className="grid grid-cols-2 gap-2 rounded-lg border border-rule bg-canvas/55 px-3.5 py-2.5 text-xs tabular-nums">
                                <div>
                                    <span className="block text-[11px] text-secondary">
                                        Simulated quote
                                    </span>
                                    <strong className="mt-0.5 block text-sm font-semibold text-ink">
                                        {inr(selected?.price)}
                                    </strong>
                                </div>
                                <div className="text-right">
                                    <span className="block text-[11px] text-secondary">
                                        Shares owned
                                    </span>
                                    <strong className="mt-0.5 block text-sm font-semibold text-ink">
                                        {shares}
                                    </strong>
                                </div>
                            </div>

                            <div className="grid gap-1.5">
                                <span className="text-xs font-medium text-secondary">
                                    Order type
                                </span>
                                <div
                                    className="grid grid-cols-3 gap-1.5"
                                    role="radiogroup"
                                    aria-label="Order type"
                                >
                                    {Object.entries(orderTypes).map(([key, label]) => {
                                        const active = type === key;
                                        return (
                                            <button
                                                key={key}
                                                type="button"
                                                role="radio"
                                                aria-checked={active}
                                                disabled={disabled}
                                                onClick={() => setType(key)}
                                                className={`min-h-9 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                                    active
                                                        ? key === 'LIMIT_BUY'
                                                            ? 'border-action bg-action/15 text-action'
                                                            : 'border-loss/60 bg-loss/12 text-loss'
                                                        : 'border-rule bg-canvas text-secondary hover:bg-raised hover:text-ink'
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        );
                                    })}
                                </div>
                                <p className="text-[11px] leading-relaxed text-secondary">
                                    {TYPE_DESCRIPTIONS[type]} Orders execute immediately if already
                                    eligible.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
                                    <span>Quantity (shares)</span>
                                    <input
                                        value={quantity}
                                        onChange={(event) => setQuantity(event.target.value)}
                                        inputMode="numeric"
                                        required
                                        disabled={disabled}
                                        className="min-h-10 w-full rounded-lg border border-rule bg-canvas px-3 text-sm font-medium tabular-nums text-ink"
                                    />
                                </label>

                                <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
                                    <span>Target price (INR)</span>
                                    <input
                                        value={target}
                                        onChange={(event) => setTarget(event.target.value)}
                                        inputMode="decimal"
                                        placeholder={selected ? String(selected.price) : '0.00'}
                                        required
                                        disabled={disabled}
                                        className="min-h-10 w-full rounded-lg border border-rule bg-canvas px-3 text-sm font-medium tabular-nums text-ink"
                                    />
                                </label>
                            </div>

                            <div className="flex items-center justify-between rounded-lg border border-rule bg-raised/45 px-3.5 py-2.5 text-xs tabular-nums">
                                <span className="text-secondary">Estimated order value</span>
                                <strong className="text-sm font-semibold text-ink">
                                    {estimatedTotal != null ? inr(estimatedTotal) : '—'}
                                </strong>
                            </div>

                            <button
                                type="submit"
                                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-action px-4 py-2.5 text-sm font-semibold text-action-ink transition-opacity hover:opacity-90 disabled:opacity-50"
                                disabled={disabled || !activeSymbol}
                            >
                                {working ? 'Processing…' : 'Create conditional order'}
                            </button>
                        </form>

                        <div className="border-t border-rule bg-canvas/45 px-5 py-3.5 text-[11px] leading-relaxed text-secondary">
                            <div className="mb-1 flex items-center gap-1.5 font-medium text-ink">
                                <Info size={13} className="text-action" aria-hidden="true" />
                                Execution rules
                            </div>
                            <p>
                                Cash and shares are not reserved in advance. Pending orders are
                                evaluated while the simulator runs and rejected if funds or shares
                                are insufficient at trigger time. A stop-loss may fill below its
                                target.
                            </p>
                        </div>
                    </section>

                    {/* Right: Pending + Completed Order Tables */}
                    <div className="flex min-w-0 flex-col gap-5">
                        {orders === null && loadError ? (
                            <div className="rounded-xl border border-rule bg-panel px-5 py-8 text-center">
                                <strong className="block text-sm font-semibold text-ink">
                                    Conditional orders unavailable right now
                                </strong>
                                <p className="mt-1 text-xs text-secondary">
                                    Use Refresh above to reload your pending and completed orders.
                                </p>
                            </div>
                        ) : (
                            <>
                                <OrderTable
                                    title="Pending orders"
                                    icon={Clock}
                                    orders={pending}
                                    loading={orders === null && loading}
                                    emptyTitle="No pending orders"
                                    emptyDescription="Active limit and stop-loss triggers waiting for a target price will appear here."
                                    disabled={cancelDisabled}
                                    onCancel={(id) =>
                                        mutate(() => conditionalOrdersApi.cancel(token, id))
                                    }
                                />

                                <OrderTable
                                    title="Completed order history"
                                    icon={CheckCircle2}
                                    orders={closed}
                                    loading={orders === null && loading}
                                    emptyTitle="No completed orders yet"
                                    emptyDescription="Filled, cancelled, and rejected conditional orders are recorded here."
                                />
                            </>
                        )}

                        <p className="text-xs text-secondary">
                            Up to 50 active pending orders appear first, alongside recent
                            completed orders (100 orders max total). Filled trades also appear in
                            Order history.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}

function OrderTable({
    title,
    icon: Icon,
    orders,
    loading,
    emptyTitle,
    emptyDescription,
    disabled,
    onCancel,
}) {
    return (
        <section className="panel min-w-0 overflow-hidden rounded-xl border border-rule bg-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div className="flex items-center gap-2">
                    <Icon size={15} className="text-action" aria-hidden="true" />
                    <h2 className="text-sm font-semibold tracking-tight text-ink">{title}</h2>
                    <span className="rounded border border-rule bg-raised px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-secondary">
                        {orders.length}
                    </span>
                </div>
            </div>

            {loading ? (
                <Loading label="Loading orders…" />
            ) : orders.length === 0 ? (
                <div className="px-5 py-8 text-center">
                    <strong className="block text-sm font-semibold text-ink">{emptyTitle}</strong>
                    <p className="mt-1 text-xs text-secondary">{emptyDescription}</p>
                </div>
            ) : (
                <ScrollableTable label={title}>
                    <table className="w-full border-collapse text-sm tabular-nums">
                        <thead>
                            <tr>
                                <th scope="col" className="pl-4 sm:pl-5">Instrument / Type</th>
                                <th scope="col" className="right">Qty</th>
                                <th scope="col" className="right">Target</th>
                                <th scope="col">Status</th>
                                <th scope="col" className={onCancel ? '' : 'pr-4 sm:pr-5'}>
                                    {onCancel ? 'Created' : 'Execution / Time'}
                                </th>
                                {onCancel && (
                                    <th scope="col" className="pr-4 text-right sm:pr-5">
                                        Action
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody>
                            {orders.map((order) => (
                                <tr key={order.id} className="transition-colors hover:bg-raised/50">
                                    <td className="pl-4 sm:pl-5">
                                        <strong className="block text-sm font-semibold text-ink">
                                            {order.symbol}
                                        </strong>
                                        <small className="block text-xs text-secondary">
                                            {orderTypes[order.type]}
                                        </small>
                                    </td>
                                    <td className="right number font-medium text-ink">
                                        {order.quantity}
                                    </td>
                                    <td className="right number font-medium text-ink">
                                        {inr(order.targetPrice)}
                                    </td>
                                    <td>
                                        <span
                                            className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${statusBadgeClass(
                                                order.status
                                            )}`}
                                        >
                                            {order.status}
                                        </span>
                                        {order.rejectionReason && (
                                            <small className="mt-1 block max-w-[200px] text-[11px] leading-snug text-loss">
                                                {order.rejectionReason}
                                            </small>
                                        )}
                                    </td>
                                    <td className={onCancel ? '' : 'pr-4 sm:pr-5'}>
                                        {!onCancel && order.executionPrice != null && (
                                            <strong className="block text-xs font-semibold text-ink">
                                                {inr(order.executionPrice)}
                                            </strong>
                                        )}
                                        <small className="nowrap block text-xs text-secondary">
                                            {dateTime(order.completedAt ?? order.createdAt)}
                                        </small>
                                    </td>
                                    {onCancel && (
                                        <td className="pr-4 text-right sm:pr-5">
                                            <button
                                                type="button"
                                                className="inline-flex min-h-8 items-center gap-1 rounded-md border border-rule bg-canvas px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-loss/50 hover:bg-loss/10 hover:text-loss disabled:opacity-50"
                                                aria-label={`Cancel ${order.symbol} conditional order`}
                                                disabled={disabled}
                                                onClick={() => onCancel(order.id)}
                                            >
                                                <XCircle size={13} aria-hidden="true" />
                                                <span>Cancel</span>
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </ScrollableTable>
            )}
        </section>
    );
}
