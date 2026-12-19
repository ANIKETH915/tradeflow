import { useRef, useState } from 'react';
import {
    ArrowDownRight,
    ArrowUpRight,
    Bell,
    BellRing,
    Check,
    Plus,
    RefreshCw,
    Star,
    Trash2,
} from 'lucide-react';

import ScrollableTable from './ScrollableTable.jsx';
import { isConnectivityFailure, isUncertain } from '../services/api.js';
import { Loading, Notice } from './Feedback.jsx';
import { normalizeAlertTarget, unreadAlertCount, watchlistApi } from '../services/watchlistApi.js';
import { dateTime, inr, pct, tone } from '../utils/format.js';

export default function Watchlist({ token, stocks, state, backendReady = true, onSelect, onLogout }) {
    const [itemSymbol, setItemSymbol] = useState('');
    const [alertSymbol, setAlertSymbol] = useState('');
    const [direction, setDirection] = useState('ABOVE');
    const [target, setTarget] = useState('');
    const [working, setWorking] = useState(false);
    const [message, setMessage] = useState('');
    const [failure, setFailure] = useState('');
    const lock = useRef(false);

    const items = state.snapshot?.items ?? [];
    const alerts = state.snapshot?.alerts ?? [];
    const activeAlerts = alerts.filter((alert) => !alert.triggeredAt);
    const triggeredAlerts = alerts
        .filter((alert) => Boolean(alert.triggeredAt))
        .sort((a, b) => Date.parse(b.triggeredAt) - Date.parse(a.triggeredAt));
    const unreadCount = unreadAlertCount(alerts);

    const available = stocks.filter((stock) => !items.some((item) => item.symbol === stock.symbol));
    const chosenItem = available.some((stock) => stock.symbol === itemSymbol)
        ? itemSymbol
        : available[0]?.symbol ?? '';
    const chosenAlert = stocks.some((stock) => stock.symbol === alertSymbol)
        ? alertSymbol
        : stocks[0]?.symbol ?? '';
    const selectedQuote = stocks.find((stock) => stock.symbol === chosenAlert);
    const disabled = !backendReady || working || !state.snapshot;

    async function mutate(action, success, after) {
        if (!backendReady || lock.current || disabled) {
            return;
        }
        lock.current = true;
        setWorking(true);
        setMessage('');
        setFailure('');
        let loggedOut = false;
        let hitConnectivity = false;
        try {
            await action();
            setMessage(success);
            after?.();
        } catch (error) {
            if (error.status === 401 && onLogout) {
                loggedOut = true;
                onLogout('Your session expired. Please sign in again.');
                return;
            }
            hitConnectivity = isConnectivityFailure(error);
            setFailure(
                error.message +
                    (isUncertain(error) ? ' Refresh to check whether the change was saved.' : '')
            );
        } finally {
            if (!loggedOut && !hitConnectivity) state.reload();
            lock.current = false;
            setWorking(false);
        }
    }

    function addItem(event) {
        event.preventDefault();
        if (chosenItem) {
            mutate(() => watchlistApi.add(token, chosenItem), `${chosenItem} saved.`);
        }
    }

    function createAlert(event) {
        event.preventDefault();
        const price = normalizeAlertTarget(target);
        if (!price || !chosenAlert) {
            setMessage('');
            setFailure('Enter a positive target price with no more than two decimal places.');
            return;
        }
        mutate(
            () =>
                watchlistApi.createAlert(token, {
                    symbol: chosenAlert,
                    direction,
                    targetPrice: price,
                }),
            'Price alert saved.',
            () => setTarget('')
        );
    }

    return (
        <div className="min-w-0">
            {(failure || state.error || message) && (
                <div className="mb-3 grid gap-2">
                    <Notice error>{failure || state.error}</Notice>
                    <Notice>{message}</Notice>
                </div>
            )}

            {/* Compact Summary Strip */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rule bg-panel px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                    <span className="inline-flex items-center gap-2 text-secondary">
                        <Star size={14} className="text-action" aria-hidden="true" />
                        <strong className="text-sm font-semibold tabular-nums text-ink">
                            {items.length}
                        </strong>
                        <span>saved stocks</span>
                    </span>
                    <span className="hidden h-4 w-px bg-rule sm:inline-block" aria-hidden="true" />
                    <span className="inline-flex items-center gap-2 text-secondary">
                        <Bell
                            size={14}
                            className={unreadCount > 0 ? 'text-action' : 'text-secondary'}
                            aria-hidden="true"
                        />
                        <strong
                            className={`text-sm font-semibold tabular-nums ${
                                unreadCount > 0 ? 'text-action' : 'text-ink'
                            }`}
                        >
                            {unreadCount}
                        </strong>
                        <span>unread alerts</span>
                    </span>
                    <span className="hidden h-4 w-px bg-rule sm:inline-block" aria-hidden="true" />
                    <span className="inline-flex items-center gap-2 text-secondary">
                        <BellRing size={14} className="text-secondary" aria-hidden="true" />
                        <strong className="text-sm font-semibold tabular-nums text-ink">
                            {activeAlerts.length}
                        </strong>
                        <span>active rules</span>
                    </span>
                </div>

                <button
                    type="button"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-raised disabled:opacity-50"
                    disabled={!backendReady || working || state.loading || state.refreshing}
                    onClick={() => {
                        if (backendReady) state.reload();
                    }}
                >
                    <RefreshCw
                        size={14}
                        className={state.loading || state.refreshing ? 'spin' : ''}
                        aria-hidden="true"
                    />
                    <span>Refresh</span>
                </button>
            </div>

            {!state.snapshot && state.loading ? (
                <Loading label="Loading your watchlist…" />
            ) : !state.snapshot ? (
                <div className="rounded-xl border border-rule bg-panel px-5 py-8 text-center">
                    <strong className="block text-sm font-semibold text-ink">
                        Watchlist unavailable right now
                    </strong>
                    <p className="mt-1 text-xs text-secondary">
                        Use Refresh above to reload your saved stocks and price alerts.
                    </p>
                </div>
            ) : (
                <div className="grid min-w-0 grid-cols-1 items-start gap-4 min-[1024px]:grid-cols-[minmax(0,63fr)_minmax(300px,37fr)]">
                    {/* Left Column (~63%): My Watchlist + Active Alerts + Notification History */}
                    <div className="grid min-w-0 gap-4">
                        {/* My Watchlist */}
                        <section className="panel min-w-0 overflow-hidden rounded-lg border border-rule bg-panel">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-3">
                                <h2 className="text-sm font-semibold text-ink">My watchlist</h2>
                                <span className="mode-tag">SIMULATED</span>
                            </div>

                            <form
                                className="flex flex-wrap items-center gap-2 border-b border-rule bg-canvas/40 px-4 py-2.5"
                                onSubmit={addItem}
                            >
                                <label htmlFor="watchlist-add-select" className="sr-only">
                                    Add an instrument
                                </label>
                                <select
                                    id="watchlist-add-select"
                                    value={chosenItem}
                                    disabled={disabled || !available.length}
                                    onChange={(event) => setItemSymbol(event.target.value)}
                                    className="min-h-9 min-w-[180px] flex-1 rounded-md border border-rule bg-canvas px-3 py-1.5 text-xs font-medium text-ink focus:border-action focus:outline-none sm:text-sm"
                                >
                                    {!available.length && (
                                        <option value="">All supported instruments saved</option>
                                    )}
                                    {available.map((stock) => (
                                        <option key={stock.symbol} value={stock.symbol}>
                                            {stock.symbol} · {stock.companyName}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    type="submit"
                                    className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-action px-3.5 py-1.5 text-xs font-semibold text-action-ink transition-opacity hover:opacity-90 disabled:opacity-50 sm:text-sm"
                                    disabled={disabled || !chosenItem}
                                >
                                    <Plus size={15} aria-hidden="true" />
                                    <span>Add</span>
                                </button>
                            </form>

                            {items.length ? (
                                <div className="min-w-0">
                                    <ScrollableTable label="Watchlist quotes">
                                        <table className="w-full border-collapse text-sm tabular-nums">
                                            <thead>
                                                <tr>
                                                    <th scope="col" className="pl-4">Instrument</th>
                                                    <th scope="col" className="right">Price (INR)</th>
                                                    <th scope="col" className="right">Change</th>
                                                    <th scope="col" className="pr-4 text-right">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {items.map((item) => {
                                                    const change = Number(item.lastChangePercent);
                                                    return (
                                                        <tr
                                                            key={item.symbol}
                                                            className="transition-colors hover:bg-raised/55"
                                                        >
                                                            <td className="pl-4">
                                                                <div className="flex items-center gap-2.5">
                                                                    <span
                                                                        className="grid h-7 w-7 shrink-0 place-items-center rounded bg-raised text-[10px] font-semibold text-action"
                                                                        aria-hidden="true"
                                                                    >
                                                                        {item.symbol.slice(0, 2)}
                                                                    </span>
                                                                    <div className="min-w-0">
                                                                        <strong className="block text-sm font-semibold text-ink">
                                                                            {item.symbol}
                                                                        </strong>
                                                                        <small className="block truncate text-xs text-secondary">
                                                                            {item.companyName}
                                                                        </small>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td className="right number font-semibold text-ink">
                                                                {inr(item.price)}
                                                            </td>
                                                            <td
                                                                className={`right number font-medium ${tone(
                                                                    item.lastChangePercent
                                                                )}`}
                                                            >
                                                                <span className="inline-flex items-center justify-end gap-0.5">
                                                                    {change < 0 ? (
                                                                        <ArrowDownRight size={13} aria-hidden="true" />
                                                                    ) : change > 0 ? (
                                                                        <ArrowUpRight size={13} aria-hidden="true" />
                                                                    ) : null}
                                                                    {pct(item.lastChangePercent)}
                                                                </span>
                                                            </td>
                                                            <td className="pr-4 text-right">
                                                                <div className="inline-flex items-center justify-end gap-1">
                                                                    <button
                                                                        type="button"
                                                                        className="grid h-8 w-8 place-items-center rounded-md border border-transparent text-secondary transition-colors hover:border-rule hover:bg-canvas hover:text-action"
                                                                        aria-label={`Set price alert for ${item.symbol}`}
                                                                        title={`Set alert for ${item.symbol}`}
                                                                        onClick={() => setAlertSymbol(item.symbol)}
                                                                    >
                                                                        <Bell size={15} aria-hidden="true" />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-rule bg-canvas px-2 text-xs font-medium text-ink transition-colors hover:border-action/50 hover:bg-raised hover:text-action"
                                                                        aria-label={`Trade ${item.symbol}`}
                                                                        onClick={() => onSelect(item.symbol)}
                                                                    >
                                                                        <span className="hidden sm:inline">Trade</span>
                                                                        <ArrowUpRight size={13} aria-hidden="true" />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="grid h-8 w-8 place-items-center rounded-md border border-transparent text-secondary transition-colors hover:border-rule hover:bg-canvas hover:text-[var(--bad)] disabled:opacity-50"
                                                                        aria-label={`Remove ${item.symbol} from watchlist`}
                                                                        disabled={disabled}
                                                                        onClick={() =>
                                                                            mutate(
                                                                                () =>
                                                                                    watchlistApi.remove(
                                                                                        token,
                                                                                        item.symbol
                                                                                    ),
                                                                                `${item.symbol} removed.`
                                                                            )
                                                                        }
                                                                    >
                                                                        <Trash2 size={14} aria-hidden="true" />
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </ScrollableTable>
                                </div>
                            ) : (
                                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-secondary">
                                    <div className="flex items-center gap-3">
                                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-rule bg-canvas text-action">
                                            <Star size={16} aria-hidden="true" />
                                        </span>
                                        <div>
                                            <strong className="block text-sm font-semibold text-ink">
                                                No saved stocks yet
                                            </strong>
                                            <p className="mt-0.5">
                                                Select an instrument above and click Add to follow simulated quotes here.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </section>

                        {/* Active Alerts */}
                        <section className="panel min-w-0 overflow-hidden rounded-lg border border-rule bg-panel">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-3">
                                <div className="flex items-center gap-2">
                                    <h2 className="text-sm font-semibold text-ink">Active alerts</h2>
                                    <span className="rounded border border-rule bg-raised px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-secondary">
                                        {activeAlerts.length} monitoring
                                    </span>
                                </div>
                                <span className="font-mono text-[11px] tabular-nums text-secondary">
                                    {alerts.length} / 50 alerts
                                </span>
                            </div>

                            {activeAlerts.length ? (
                                <div className="divide-y divide-rule">
                                    {activeAlerts.map((alert) => {
                                        const isAbove = alert.direction === 'ABOVE';
                                        return (
                                            <div
                                                key={alert.id}
                                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-raised/45"
                                            >
                                                <div className="flex min-w-0 items-center gap-2.5">
                                                    <strong className="text-sm font-semibold text-ink">
                                                        {alert.symbol}
                                                    </strong>
                                                    <span
                                                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                                                            isAbove
                                                                ? 'bg-action/12 text-action'
                                                                : 'bg-[var(--bad)]/12 text-[var(--bad)]'
                                                        }`}
                                                    >
                                                        {isAbove ? (
                                                            <ArrowUpRight size={12} aria-hidden="true" />
                                                        ) : (
                                                            <ArrowDownRight size={12} aria-hidden="true" />
                                                        )}
                                                        {isAbove ? 'At or above' : 'At or below'}
                                                    </span>
                                                </div>

                                                <div className="flex items-center gap-3 tabular-nums">
                                                    <strong className="text-sm font-semibold text-ink">
                                                        {inr(alert.targetPrice)}
                                                    </strong>
                                                    <span className="rounded border border-rule bg-canvas px-2 py-0.5 text-[11px] text-secondary">
                                                        Monitoring
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="grid h-8 w-8 place-items-center rounded-md text-secondary transition-colors hover:bg-canvas hover:text-[var(--bad)] disabled:opacity-50"
                                                        aria-label={`Delete ${alert.symbol} price alert`}
                                                        disabled={disabled}
                                                        onClick={() =>
                                                            mutate(
                                                                () =>
                                                                    watchlistApi.removeAlert(
                                                                        token,
                                                                        alert.id
                                                                    ),
                                                                'Alert removed.'
                                                            )
                                                        }
                                                    >
                                                        <Trash2 size={14} aria-hidden="true" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="px-4 py-5 text-xs text-secondary">
                                    No active price alerts. Use <strong className="text-ink">Create price alert</strong> to monitor a target price.
                                </p>
                            )}
                        </section>

                        {/* Notification History */}
                        <section className="panel min-w-0 overflow-hidden rounded-lg border border-rule bg-panel">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-3">
                                <div className="flex items-center gap-2">
                                    <h2 className="text-sm font-semibold text-ink">
                                        Notification history
                                    </h2>
                                    {unreadCount > 0 && (
                                        <span className="rounded bg-action/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-action">
                                            {unreadCount} unread
                                        </span>
                                    )}
                                </div>
                                <span className="text-[11px] text-secondary">
                                    Newest triggered first
                                </span>
                            </div>

                            {triggeredAlerts.length ? (
                                <div className="divide-y divide-rule">
                                    {triggeredAlerts.map((alert) => {
                                        const isUnread = !alert.acknowledgedAt;
                                        return (
                                            <div
                                                key={alert.id}
                                                className={`flex flex-wrap items-center justify-between gap-3 border-l-2 px-4 py-2.5 text-xs transition-colors ${
                                                    isUnread
                                                        ? 'border-l-action bg-raised/55'
                                                        : 'border-l-transparent bg-panel hover:bg-raised/35'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <strong className="text-sm font-semibold text-ink">
                                                            {alert.symbol}
                                                        </strong>
                                                        <span className="font-mono text-[11px] text-secondary">
                                                            {alert.direction === 'ABOVE' ? '≥' : '≤'}{' '}
                                                            {inr(alert.targetPrice)}
                                                        </span>
                                                        <span
                                                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                                                isUnread
                                                                    ? 'bg-action/15 text-action'
                                                                    : 'border border-rule text-secondary'
                                                            }`}
                                                        >
                                                            {isUnread ? 'Unread' : 'Read'}
                                                        </span>
                                                    </div>
                                                    <p className="mt-0.5 text-[11px] tabular-nums text-secondary">
                                                        Triggered at{' '}
                                                        <strong className="font-semibold text-ink">
                                                            {inr(alert.triggeredPrice)}
                                                        </strong>{' '}
                                                        · {dateTime(alert.triggeredAt)}
                                                    </p>
                                                </div>

                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    {isUnread && (
                                                        <button
                                                            type="button"
                                                            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-action/40 bg-canvas px-2.5 py-1 text-xs font-semibold text-action transition-colors hover:bg-action hover:text-action-ink disabled:opacity-50"
                                                            disabled={disabled}
                                                            onClick={() =>
                                                                mutate(
                                                                    () =>
                                                                        watchlistApi.acknowledge(
                                                                            token,
                                                                            alert.id
                                                                        ),
                                                                    'Alert marked as read.'
                                                                )
                                                            }
                                                        >
                                                            <Check size={13} aria-hidden="true" />
                                                            <span>Mark read</span>
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className="grid h-8 w-8 place-items-center rounded-md text-secondary transition-colors hover:bg-canvas hover:text-[var(--bad)] disabled:opacity-50"
                                                        aria-label={`Delete ${alert.symbol} price alert`}
                                                        disabled={disabled}
                                                        onClick={() =>
                                                            mutate(
                                                                () =>
                                                                    watchlistApi.removeAlert(
                                                                        token,
                                                                        alert.id
                                                                    ),
                                                                'Alert removed.'
                                                            )
                                                        }
                                                    >
                                                        <Trash2 size={14} aria-hidden="true" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="px-4 py-5 text-xs text-secondary">
                                    No triggered notifications yet. Alerts will appear here chronologically when simulated quotes meet your target.
                                </p>
                            )}
                        </section>
                    </div>

                    {/* Right Column (~37%): Create Price Alert */}
                    <section className="panel min-w-0 overflow-hidden rounded-lg border border-rule bg-panel min-[1024px]:sticky min-[1024px]:top-4">
                        <div className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
                            <h2 className="text-sm font-semibold text-ink">Create price alert</h2>
                            <Bell size={16} className="text-action" aria-hidden="true" />
                        </div>

                        <form className="grid gap-3.5 p-4" onSubmit={createAlert}>
                            <div className="grid gap-1.5">
                                <label
                                    htmlFor="alert-instrument"
                                    className="text-xs font-semibold text-ink"
                                >
                                    Instrument
                                </label>
                                <select
                                    id="alert-instrument"
                                    value={chosenAlert}
                                    disabled={disabled || !stocks.length}
                                    onChange={(event) => setAlertSymbol(event.target.value)}
                                    className="min-h-9 w-full min-w-0 rounded-md border border-rule bg-canvas px-3 py-1.5 text-sm font-medium text-ink focus:border-action focus:outline-none"
                                >
                                    {!stocks.length && <option value="">No quotes available</option>}
                                    {stocks.map((stock) => (
                                        <option key={stock.symbol} value={stock.symbol}>
                                            {stock.symbol} · {stock.companyName}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex items-center justify-between gap-2 rounded-md border border-rule bg-canvas/70 px-3 py-2 text-xs">
                                <span className="text-secondary">Current simulated price</span>
                                <span className="flex items-center gap-2 tabular-nums">
                                    <strong className="text-sm font-semibold text-ink">
                                        {selectedQuote ? inr(selectedQuote.price) : '—'}
                                    </strong>
                                    {selectedQuote && (
                                        <span
                                            className={`font-medium ${tone(
                                                selectedQuote.lastChangePercent
                                            )}`}
                                        >
                                            {pct(selectedQuote.lastChangePercent)}
                                        </span>
                                    )}
                                </span>
                            </div>

                            <div className="grid gap-1.5">
                                <span className="text-xs font-semibold text-ink">
                                    Trigger condition
                                </span>
                                <div
                                    role="group"
                                    aria-label="Alert trigger condition"
                                    className="grid grid-cols-2 gap-1 rounded-md border border-rule bg-canvas p-1"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={direction === 'ABOVE'}
                                        disabled={disabled}
                                        onClick={() => setDirection('ABOVE')}
                                        className={`inline-flex min-h-8 items-center justify-center gap-1 rounded text-xs font-semibold transition-colors ${
                                            direction === 'ABOVE'
                                                ? 'border border-action/50 bg-action/15 text-action'
                                                : 'text-secondary hover:text-ink'
                                        }`}
                                    >
                                        <ArrowUpRight size={13} aria-hidden="true" />
                                        At or above
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={direction === 'BELOW'}
                                        disabled={disabled}
                                        onClick={() => setDirection('BELOW')}
                                        className={`inline-flex min-h-8 items-center justify-center gap-1 rounded text-xs font-semibold transition-colors ${
                                            direction === 'BELOW'
                                                ? 'border border-loss/50 bg-loss/15 text-loss'
                                                : 'text-secondary hover:text-ink'
                                        }`}
                                    >
                                        <ArrowDownRight size={13} aria-hidden="true" />
                                        At or below
                                    </button>
                                </div>
                            </div>

                            <div className="grid gap-1.5">
                                <label
                                    htmlFor="alert-target-price"
                                    className="text-xs font-semibold text-ink"
                                >
                                    Target price (INR)
                                </label>
                                <div className="flex min-h-10 items-center rounded-md border border-rule bg-canvas px-3 transition-colors focus-within:border-action focus-within:ring-2 focus-within:ring-action/20">
                                    <span className="mr-1.5 text-sm text-secondary" aria-hidden="true">
                                        ₹
                                    </span>
                                    <input
                                        id="alert-target-price"
                                        type="text"
                                        inputMode="decimal"
                                        value={target}
                                        maxLength={20}
                                        disabled={disabled}
                                        placeholder={
                                            selectedQuote
                                                ? Number(selectedQuote.price).toFixed(2)
                                                : '18000.00'
                                        }
                                        required
                                        onChange={(event) => setTarget(event.target.value)}
                                        className="w-full min-w-0 bg-transparent py-1.5 text-sm font-medium tabular-nums text-ink placeholder:text-secondary/65 focus:outline-none"
                                    />
                                </div>
                            </div>

                            <button
                                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md bg-action px-4 py-2 text-sm font-semibold text-action-ink transition-opacity hover:opacity-90 disabled:opacity-50"
                                type="submit"
                                disabled={disabled || !chosenAlert}
                            >
                                <Bell size={15} aria-hidden="true" />
                                <span>Save price alert</span>
                            </button>

                            <p className="text-[11px] leading-relaxed text-secondary">
                                One-time in-app alerts use recorded simulated quotes. A condition
                                already met triggers immediately. No order is placed.
                            </p>
                        </form>
                    </section>
                </div>
            )}
        </div>
    );
}
