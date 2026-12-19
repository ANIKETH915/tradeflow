import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, HelpCircle, RefreshCw } from 'lucide-react';

import { request } from '../services/api.js';
import { dateTime, inr, pct, tone } from '../utils/format.js';
import { Notice } from './Feedback.jsx';
import TerminalPlot from './TerminalPlot.jsx';

const RANGES = [
    ['1H', 'Last 1 hour'],
    ['1D', 'Last 24 hours'],
    ['7D', 'Last 7 days'],
];
const INTERVALS = [['5M', '5 min'], ['15M', '15 min'], ['30M', '30 min'], ['1H', '1 hour']];
const INDICATORS = [
    ['sma20', 'SMA 20', 'Simple Moving Average of the last 20 candles — tracks short-term trend.'],
    ['sma50', 'SMA 50', 'Simple Moving Average of the last 50 candles — tracks medium-term trend.'],
    ['ema20', 'EMA 20', 'Exponential Moving Average (20 candles) — reacts faster to recent price changes.'],
];

export default function PriceHistory({ stock, backendReady = true }) {
    const [range, setRange] = useState('1D');
    const [interval, setIntervalValue] = useState('15M');
    const [mode, setMode] = useState('candles');
    const [enabled, setEnabled] = useState(['sma20']);
    const [showRsi, setShowRsi] = useState(false);
    const [showGuide, setShowGuide] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [refreshing, setRefreshing] = useState(false);
    const [revision, setRevision] = useState(0);
    const symbol = stock?.symbol;
    const quoteUpdatedAt = stock?.updatedAt;
    const key = `${symbol}:${range}:${interval}`;

    useEffect(() => {
        if (!symbol || !backendReady) {
            setRefreshing(false);
            return undefined;
        }
        const controller = new AbortController();
        let fetching = false;

        async function load() {
            if (fetching || controller.signal.aborted) {
                return;
            }
            fetching = true;
            setRefreshing(true);
            try {
                const query = new URLSearchParams({ range, interval });
                const data = await request(
                    `/market/stocks/${encodeURIComponent(symbol)}/history?${query}`,
                    { signal: controller.signal }
                );
                if (!Array.isArray(data.bars)) {
                    throw new Error('Chart data is unavailable right now. Use Refresh to try again.');
                }
                if (!controller.signal.aborted) {
                    setResult({ key, data });
                    setError(null);
                }
            } catch (failure) {
                if (!controller.signal.aborted) {
                    setError({ key, message: failure.message });
                }
            } finally {
                fetching = false;
                if (!controller.signal.aborted) {
                    setRefreshing(false);
                }
            }
        }

        load();
        const timer = window.setInterval(() => {
            if (!document.hidden) {
                load();
            }
        }, 60000);
        return () => {
            controller.abort();
            window.clearInterval(timer);
        };
    }, [symbol, range, interval, key, revision, quoteUpdatedAt, backendReady]);

    function toggleIndicator(indicatorKey) {
        setEnabled((current) =>
            current.includes(indicatorKey)
                ? current.filter((item) => item !== indicatorKey)
                : [...current, indicatorKey]
        );
    }

    if (!symbol) {
        return null;
    }

    const currentError = error?.key === key ? error.message : '';
    const change = Number(stock.lastChangePercent);
    const isNegative = change < 0;

    return (
        <section
            className="panel price-history flex min-w-0 flex-col overflow-hidden rounded-lg border border-rule bg-panel min-[1180px]:rounded-none min-[1180px]:border-0"
            aria-labelledby="chart-instrument-heading"
        >
            <div className="flex min-h-[58px] flex-wrap items-center justify-between gap-2.5 border-b border-rule px-4 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <span
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-rule bg-raised text-xs font-semibold text-action"
                        aria-hidden="true"
                    >
                        {symbol.slice(0, 2)}
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2
                                id="chart-instrument-heading"
                                className="text-sm font-semibold tracking-tight text-ink sm:text-base"
                            >
                                {stock.companyName}
                            </h2>
                            <span className="rounded border border-rule bg-raised px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink">
                                {symbol}
                            </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-secondary">
                            Updated {dateTime(stock.updatedAt)}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right tabular-nums">
                        <strong className="block text-base font-semibold tracking-tight text-ink sm:text-lg">
                            {inr(stock.price)}
                        </strong>
                        <span
                            className={`inline-flex items-center justify-end gap-0.5 text-xs font-medium ${tone(
                                stock.lastChangePercent
                            )}`}
                        >
                            {isNegative ? (
                                <ArrowDownRight size={13} aria-hidden="true" />
                            ) : change > 0 ? (
                                <ArrowUpRight size={13} aria-hidden="true" />
                            ) : null}
                            <span>{pct(stock.lastChangePercent)}</span>
                        </span>
                    </div>

                    <button
                        type="button"
                        className="terminal-refresh inline-flex min-h-8 items-center gap-1.5 rounded-md border border-rule bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-raised disabled:opacity-50"
                        disabled={!backendReady || refreshing}
                        onClick={() => {
                            if (backendReady) setRevision((value) => value + 1);
                        }}
                        aria-label="Refresh chart"
                    >
                        <RefreshCw
                            size={13}
                            className={refreshing ? 'spin' : ''}
                            aria-hidden="true"
                        />
                        <span>Refresh</span>
                    </button>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-canvas/40 px-4 py-2">
                <div className="flex flex-wrap items-center gap-2">
                    <div
                        className="terminal-segment inline-flex overflow-hidden rounded-md border border-rule bg-canvas"
                        role="group"
                        aria-label="History range"
                    >
                        {RANGES.map(([value, titleText]) => (
                            <button
                                type="button"
                                key={value}
                                title={titleText}
                                aria-pressed={range === value}
                                onClick={() => setRange(value)}
                                className="px-2.5 py-1.5 text-xs font-medium transition-colors"
                            >
                                {value}
                            </button>
                        ))}
                    </div>

                    <label className="terminal-interval inline-flex items-center gap-1.5 text-xs text-secondary">
                        <span>Interval</span>
                        <select
                            aria-label="Candle interval"
                            value={interval}
                            onChange={(event) => setIntervalValue(event.target.value)}
                            className="rounded-md border border-rule bg-canvas px-2 py-1.5 text-xs font-medium text-ink"
                        >
                            {INTERVALS.map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div
                        className="terminal-segment inline-flex overflow-hidden rounded-md border border-rule bg-canvas"
                        role="group"
                        aria-label="Chart type"
                    >
                        <button
                            type="button"
                            aria-pressed={mode === 'candles'}
                            onClick={() => setMode('candles')}
                            className="px-2.5 py-1.5 text-xs font-medium transition-colors"
                        >
                            Candles
                        </button>
                        <button
                            type="button"
                            aria-pressed={mode === 'line'}
                            onClick={() => setMode('line')}
                            className="px-2.5 py-1.5 text-xs font-medium transition-colors"
                        >
                            Line
                        </button>
                    </div>
                </div>

                <div
                    className="terminal-indicators flex flex-wrap items-center gap-1.5 border-0 p-0"
                    role="group"
                    aria-label="Technical indicators"
                >
                    {INDICATORS.map(([value, label, description]) => {
                        const active = enabled.includes(value);
                        return (
                            <button
                                type="button"
                                key={value}
                                title={description}
                                aria-pressed={active}
                                onClick={() => toggleIndicator(value)}
                                className={`rounded-md border border-rule px-2.5 py-1 text-xs font-medium transition-colors ${
                                    active
                                        ? 'bg-raised text-action shadow-[inset_0_-2px_0_var(--accent)]'
                                        : 'bg-canvas text-ink hover:bg-raised'
                                }`}
                            >
                                {label}
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        title="Relative Strength Index (14 candles, 0–100) — helps spot momentum above 70 or below 30."
                        aria-pressed={showRsi}
                        onClick={() => setShowRsi((value) => !value)}
                        className={`rounded-md border border-rule px-2.5 py-1 text-xs font-medium transition-colors ${
                            showRsi
                                ? 'bg-raised text-action shadow-[inset_0_-2px_0_var(--accent)]'
                                : 'bg-canvas text-ink hover:bg-raised'
                        }`}
                    >
                        RSI 14
                    </button>
                    <button
                        type="button"
                        aria-expanded={showGuide}
                        aria-label="Guide — toggle indicator explanations"
                        onClick={() => setShowGuide((value) => !value)}
                        className={`inline-flex items-center gap-1 rounded-md border border-rule px-2 py-1 text-xs font-medium transition-colors ${
                            showGuide
                                ? 'bg-raised text-action'
                                : 'bg-canvas text-secondary hover:text-ink'
                        }`}
                    >
                        <HelpCircle size={13} aria-hidden="true" />
                        <span>Guide</span>
                    </button>
                </div>
            </div>

            {showGuide && (
                <div className="grid gap-1.5 border-b border-rule bg-canvas/60 px-4 py-2.5 text-xs text-secondary sm:grid-cols-2">
                    <div>
                        <strong className="text-ink">Candles vs. Line:</strong> Candles show Open, High, Low, and Close for each bucket; Line connects closing prices.
                    </div>
                    <div>
                        <strong className="text-ink">SMA 20 / 50 &amp; EMA 20:</strong> Moving averages smooth price movement; EMA reacts sooner to recent changes.
                    </div>
                    <div className="sm:col-span-2">
                        <strong className="text-ink">RSI 14:</strong> Momentum oscillator from 0 to 100 displayed below the chart (requires 15 observed candles).
                    </div>
                </div>
            )}

            {currentError && (
                <div className="px-4 pt-3">
                    <Notice error>{currentError}</Notice>
                </div>
            )}

            {result?.key === key ? (
                <>
                    {currentError && (
                        <p className="px-4 pt-2 text-xs text-secondary" role="status">
                            Showing the last successful snapshot.
                        </p>
                    )}
                    <TerminalPlot
                        key={key}
                        result={result.data}
                        mode={mode}
                        enabled={enabled}
                        showRsi={showRsi}
                    />
                </>
            ) : (
                <div className="flex min-h-[300px] flex-col items-center justify-center px-4 py-8 text-center">
                    <strong className="text-sm font-semibold text-ink">
                        {currentError ? 'History unavailable right now' : 'Loading recorded candles…'}
                    </strong>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-secondary">
                        {currentError
                            ? 'Use Refresh above to request the latest simulated observations.'
                            : 'Fetching observed price buckets from the TradeFlow backend.'}
                    </p>
                </div>
            )}

            <div className="border-t border-rule px-3.5 py-2 text-[11px] leading-relaxed text-secondary">
                Observed simulated buckets up to 7 days · Unrecorded intervals stay blank (no invented prices or volume).
            </div>
        </section>
    );
}
