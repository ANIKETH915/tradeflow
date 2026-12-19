import { useEffect, useRef, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    ArrowDownRight,
    ArrowUpRight,
    FlaskConical,
    Play,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import ScrollableTable from './ScrollableTable.jsx';
import { Loading } from './Feedback.jsx';
import { getRisk, runBacktest } from '../services/researchApi.js';
import { equityHistory, minimumSamples, validCapital } from '../utils/research.js';
import { portfolioPlot } from '../utils/portfolioChart.js';
import { dateTime, inr, pct, tone } from '../utils/format.js';

const strategies = [
    ['BUY_HOLD', 'Buy & hold'],
    ['SMA_CROSSOVER', 'SMA 5 / 20 crossover'],
    ['RSI', 'RSI 14 (30 / 70)'],
];

const strategyDescriptions = {
    BUY_HOLD: 'Buys at the first recorded quote and holds through the end of the selected window.',
    SMA_CROSSOVER: 'Buys when the 5-sample SMA crosses above the 20-sample SMA; exits on cross below.',
    RSI: 'Buys when RSI 14 drops below 30 (oversold) and exits when RSI rises above 70 (overbought).',
};

function formatNumber(value, suffix = '') {
    if (value == null) return '—';
    const num = Number(value);
    return Number.isFinite(num) ? `${num.toFixed(2)}${suffix}` : '—';
}

function riskBand(score) {
    if (score == null) return { label: 'Insufficient data', toneClass: 'text-secondary border-rule bg-raised' };
    const value = Number(score);
    if (value < 35) return { label: 'Lower risk', toneClass: 'text-gain border-gain/30 bg-gain/10' };
    if (value < 65) return { label: 'Moderate risk', toneClass: 'text-ink border-rule bg-raised' };
    return { label: 'Elevated risk', toneClass: 'text-loss border-loss/30 bg-loss/10' };
}

function EquityChart({ equity }) {
    const [hoveredIndex, setHoveredIndex] = useState(null);
    const plot = portfolioPlot(equityHistory(equity));
    if (!plot) return null;

    const ticks = [
        { y: 12, value: plot.max },
        { y: 110, value: (plot.max + plot.min) / 2 },
        { y: 208, value: plot.min },
    ];
    const keyPoints = plot.points.filter(
        (point, index) =>
            index === 0 ||
            index === plot.points.length - 1 ||
            point.time - plot.points[index - 1].time > 900000 ||
            plot.points[index + 1].time - point.time > 900000
    );
    const activePoint =
        hoveredIndex != null && plot.points[hoveredIndex] ? plot.points[hoveredIndex] : null;
    const latestPoint = plot.points[plot.points.length - 1];

    function handleMouseMove(event) {
        const rect = event.currentTarget.getBoundingClientRect();
        if (!rect.width || !plot.points.length) return;
        const svgX = ((event.clientX - rect.left) / rect.width) * 640;
        let closest = 0;
        let minDist = Infinity;
        for (let i = 0; i < plot.points.length; i++) {
            const dist = Math.abs(plot.points[i].x - svgX);
            if (dist < minDist) {
                minDist = dist;
                closest = i;
            }
        }
        setHoveredIndex(closest);
    }

    return (
        <div className="rounded-lg border border-rule bg-canvas/45 p-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-medium text-secondary">
                    {activePoint
                        ? `Observation · ${dateTime(new Date(activePoint.time).toISOString())}`
                        : `Simulated equity curve · ${dateTime(new Date(latestPoint.time).toISOString())}`}
                </span>
                <strong className="font-semibold text-ink">
                    {inr(activePoint ? activePoint.value : latestPoint.value)}
                </strong>
            </div>

            <div className="flex h-[240px] min-w-0 gap-3 sm:h-[265px]">
                <div
                    className="flex shrink-0 flex-col justify-between py-3 text-right font-mono text-[11px] leading-none tabular-nums text-secondary"
                    aria-hidden="true"
                >
                    {ticks.map((tick) => (
                        <span key={tick.y}>{inr(tick.value)}</span>
                    ))}
                </div>
                <div className="relative min-w-0 flex-1">
                    <svg
                        viewBox="0 0 640 220"
                        preserveAspectRatio="none"
                        className="h-full w-full cursor-crosshair overflow-visible"
                        role="img"
                        aria-label="Simulated strategy equity over recorded observations"
                        onMouseMove={handleMouseMove}
                        onMouseLeave={() => setHoveredIndex(null)}
                    >
                        {ticks.map((tick) => (
                            <line
                                key={tick.y}
                                x1="0"
                                x2="640"
                                y1={tick.y}
                                y2={tick.y}
                                stroke="var(--line)"
                                strokeDasharray="3 5"
                                strokeOpacity="0.85"
                                vectorEffect="non-scaling-stroke"
                            />
                        ))}
                        <path
                            d={plot.path}
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth="2.4"
                            vectorEffect="non-scaling-stroke"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                        />
                        {activePoint && (
                            <line
                                x1={activePoint.x}
                                x2={activePoint.x}
                                y1="8"
                                y2="212"
                                stroke="var(--accent)"
                                strokeOpacity="0.45"
                                strokeDasharray="3 3"
                                vectorEffect="non-scaling-stroke"
                            />
                        )}
                    </svg>
                    {keyPoints.map((point) => (
                        <span
                            key={point.time}
                            aria-hidden="true"
                            className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-action"
                            style={{
                                left: `${(point.x / 640) * 100}%`,
                                top: `${(point.y / 220) * 100}%`,
                            }}
                        />
                    ))}
                    {activePoint && (
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-action"
                            style={{
                                left: `${(activePoint.x / 640) * 100}%`,
                                top: `${(activePoint.y / 220) * 100}%`,
                            }}
                        />
                    )}
                </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-rule/70 pt-2 text-[11px] text-secondary tabular-nums">
                <span>{dateTime(new Date(plot.first).toISOString())}</span>
                <span>{dateTime(new Date(plot.last).toISOString())}</span>
            </div>
        </div>
    );
}

export default function ResearchLab({ token, stocks, backendReady = true, onLogout }) {
    const [range, setRange] = useState('7D');
    const [risk, setRisk] = useState(null);
    const [riskLoading, setRiskLoading] = useState(true);
    const [riskError, setRiskError] = useState('');
    const [revision, setRevision] = useState(0);
    const [selectedSymbol, setSymbol] = useState(stocks[0]?.symbol ?? '');
    const [rangeWindow, setRangeWindow] = useState('7D');
    const [strategy, setStrategy] = useState('SMA_CROSSOVER');
    const [capital, setCapital] = useState('100000');
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const pending = useRef(null);
    const selected = stocks.some((stock) => stock.symbol === selectedSymbol)
        ? selectedSymbol
        : stocks[0]?.symbol ?? '';

    useEffect(() => {
        if (!backendReady) {
            setRiskLoading(false);
            return undefined;
        }
        const controller = new AbortController();
        let active = true;
        setRiskLoading(true);
        setRiskError('');
        getRisk(token, range, controller.signal)
            .then((data) => {
                if (active) setRisk(data);
            })
            .catch((failure) => {
                if (!active || failure.name === 'AbortError') return;
                if (failure.status === 401) {
                    onLogout('Your session expired. Please sign in again.');
                } else {
                    setRiskError(failure.message);
                }
            })
            .finally(() => {
                if (active) setRiskLoading(false);
            });
        return () => {
            active = false;
            controller.abort();
        };
    }, [token, range, revision, onLogout, backendReady]);

    useEffect(
        () => () => {
            pending.current?.abort();
            pending.current = null;
        },
        [token]
    );

    async function submit(event) {
        event.preventDefault();
        if (!backendReady || pending.current || !selected || !validCapital(capital)) return;
        const controller = new AbortController();
        pending.current = controller;
        const options = { symbol: selected, range: rangeWindow, strategy, capital };
        setBusy(true);
        setError('');
        setResult(null);
        try {
            const data = await runBacktest(token, options, controller.signal);
            if (pending.current === controller) setResult({ options, data });
        } catch (failure) {
            if (pending.current !== controller || failure.name === 'AbortError') return;
            if (failure.status === 401) {
                onLogout('Your session expired. Please sign in again.');
            } else {
                setError(failure.message);
            }
        } finally {
            if (pending.current === controller) {
                pending.current = null;
                setBusy(false);
            }
        }
    }

    const band = risk ? riskBand(risk.score) : null;
    const scorePct =
        risk?.score == null ? 0 : Math.max(0, Math.min(100, Number(risk.score) || 0));
    const strategyRetNum = Number(result?.data?.returnPercent) || 0;
    const benchmarkRetNum = Number(result?.data?.benchmarkReturnPercent) || 0;

    return (
        <div className="flex min-w-0 flex-col gap-5">
            {/* Compact Header */}
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                        Strategy lab
                    </h1>
                    <p className="mt-0.5 text-xs text-secondary sm:text-sm">
                        Observed portfolio risk metrics and historical strategy backtesting on
                        recorded quotes.
                    </p>
                </div>
                <span className="rounded border border-rule bg-panel px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-secondary">
                    Educational simulation · No live trades
                </span>
            </div>

            {/* Area 1: Portfolio Risk Analysis */}
            <section
                aria-label="Portfolio risk analysis"
                className="panel min-w-0 overflow-hidden rounded-xl border border-rule bg-panel"
            >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3.5">
                    <div className="flex items-center gap-2">
                        <ShieldAlert size={16} className="text-action" aria-hidden="true" />
                        <div>
                            <h2 className="text-sm font-semibold tracking-tight text-ink">
                                Portfolio risk analysis ({risk?.range ?? range})
                                {riskLoading && risk ? ` · Loading ${range}…` : ''}
                            </h2>
                            <p className="text-xs text-secondary">
                                Calculated from observed account snapshots, not a forecast.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div
                            className="inline-flex rounded-lg border border-rule bg-canvas/70 p-0.5"
                            role="group"
                            aria-label="Risk history range"
                        >
                            {['1D', '7D', '30D'].map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    aria-pressed={range === item}
                                    onClick={() => setRange(item)}
                                    className={`min-h-8 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                                        range === item
                                            ? 'bg-action text-action-ink'
                                            : 'text-secondary hover:text-ink'
                                    }`}
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-raised disabled:opacity-50"
                            disabled={riskLoading || !backendReady}
                            onClick={() => {
                                if (backendReady) setRevision((value) => value + 1);
                            }}
                        >
                            <RefreshCw
                                size={14}
                                className={riskLoading ? 'spin' : ''}
                                aria-hidden="true"
                            />
                            <span>{riskLoading && risk ? 'Refreshing…' : 'Refresh risk'}</span>
                        </button>
                    </div>
                </div>

                {riskError && (
                    <p
                        className="m-4 rounded-lg border border-loss/40 bg-loss/10 px-4 py-3 text-sm text-loss"
                        role="alert"
                    >
                        {risk && risk.range !== range
                            ? `Could not load ${range} risk metrics (${riskError}) — showing ${risk.range}.`
                            : riskError}
                    </p>
                )}

                {!risk && !riskError && <Loading label="Loading recorded risk metrics…" />}

                {risk && (
                    <>
                        <div className="grid grid-cols-1 divide-y divide-rule sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
                            <div
                                className="flex min-w-0 flex-col justify-between bg-raised/40 p-4 sm:col-span-2 lg:col-span-1"
                                title="Weighted heuristic: 40% concentration, 40% scaled drawdown, 20% scaled volatility"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                        Risk score
                                    </span>
                                    {band && (
                                        <span
                                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${band.toneClass}`}
                                        >
                                            {band.label}
                                        </span>
                                    )}
                                </div>
                                <strong className="mt-2 block text-2xl font-semibold tracking-tight tabular-nums text-ink">
                                    {formatNumber(risk.score, ' / 100')}
                                </strong>
                                <div
                                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-raised"
                                    aria-hidden="true"
                                >
                                    <div
                                        className="h-full rounded-full bg-action transition-all"
                                        style={{ width: `${scorePct}%` }}
                                    />
                                </div>
                            </div>

                            <div
                                className="flex min-w-0 flex-col justify-between p-4 sm:border-t sm:border-rule lg:border-t-0"
                                title="Largest single stock holding as a percentage of total net worth"
                            >
                                <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                    Concentration
                                </span>
                                <strong className="mt-2 block text-xl font-semibold tracking-tight tabular-nums text-ink">
                                    {formatNumber(risk.largestStockPercent, '%')}
                                </strong>
                                <small className="mt-1 text-xs text-secondary">
                                    Largest stock / net worth
                                </small>
                            </div>

                            <div
                                className="flex min-w-0 flex-col justify-between p-4 sm:border-l sm:border-t sm:border-rule lg:border-l-0 lg:border-t-0"
                                title="Largest observed peak-to-trough decline over the selected window"
                            >
                                <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                    Max drawdown
                                </span>
                                <strong className="mt-2 block text-xl font-semibold tracking-tight tabular-nums text-ink">
                                    {formatNumber(risk.metrics.maxDrawdownPercent, '%')}
                                </strong>
                                <small className="mt-1 text-xs text-secondary">
                                    Peak-to-trough drop
                                </small>
                            </div>

                            <div
                                className="flex min-w-0 flex-col justify-between p-4 sm:border-t sm:border-rule lg:border-t-0"
                                title="Standard deviation of per-sample returns; requires at least 12 comparable returns"
                            >
                                <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                    Volatility
                                </span>
                                <strong className="mt-2 block text-xl font-semibold tracking-tight tabular-nums text-ink">
                                    {formatNumber(risk.metrics.volatilityPercent, '%')}
                                </strong>
                                <small className="mt-1 text-xs text-secondary">
                                    Per-sample dispersion
                                </small>
                            </div>

                            <div
                                className="flex min-w-0 flex-col justify-between p-4 sm:border-l sm:border-t sm:border-rule lg:border-l-0 lg:border-t-0"
                                title="Per-sample Sharpe ratio using a 0% reference rate; requires at least 12 returns"
                            >
                                <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                    Sharpe ratio
                                </span>
                                <strong className="mt-2 block text-xl font-semibold tracking-tight tabular-nums text-ink">
                                    {formatNumber(risk.metrics.sharpePerSample)}
                                </strong>
                                <small className="mt-1 text-xs text-secondary">
                                    Per-sample (0% ref)
                                </small>
                            </div>
                        </div>

                        <div className="border-t border-rule bg-canvas/45 px-5 py-2.5 text-[11px] text-secondary">
                            {risk.metrics.samples} snapshots · {risk.metrics.comparableReturns}{' '}
                            comparable returns. Volatility and Sharpe require 12 returns; missing
                            values are not zero. Weights: 40% concentration, 40% drawdown, 20%
                            volatility.
                        </div>
                    </>
                )}
            </section>

            {/* Area 2: Strategy Backtesting */}
            <section
                aria-label="Strategy backtesting"
                className="panel min-w-0 overflow-hidden rounded-xl border border-rule bg-panel"
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                    <div className="flex items-center gap-2">
                        <FlaskConical size={16} className="text-action" aria-hidden="true" />
                        <div>
                            <h2 className="text-sm font-semibold tracking-tight text-ink">
                                Strategy backtest
                            </h2>
                            <p className="text-xs text-secondary">
                                Test rule-based entries and exits on recorded simulated quotes.
                            </p>
                        </div>
                    </div>
                </div>

                {/* Compact Configuration Workflow */}
                <form
                    onSubmit={submit}
                    className="grid grid-cols-1 items-end gap-3 border-b border-rule bg-canvas/35 px-5 py-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,0.75fr)_minmax(0,1.1fr)_auto]"
                >
                    <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
                        <span>Instrument</span>
                        <select
                            value={selected}
                            onChange={(event) => setSymbol(event.target.value)}
                            className="min-h-10 w-full rounded-lg border border-rule bg-panel px-3 text-sm font-medium text-ink focus:border-action focus:outline-none"
                        >
                            {stocks.length === 0 ? (
                                <option value="">No instruments available</option>
                            ) : (
                                stocks.map((stock) => (
                                    <option key={stock.symbol} value={stock.symbol}>
                                        {stock.symbol} · {stock.companyName}
                                    </option>
                                ))
                            )}
                        </select>
                    </label>

                    <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
                        <span>Strategy</span>
                        <select
                            value={strategy}
                            onChange={(event) => setStrategy(event.target.value)}
                            className="min-h-10 w-full rounded-lg border border-rule bg-panel px-3 text-sm font-medium text-ink focus:border-action focus:outline-none"
                        >
                            {strategies.map(([key, name]) => (
                                <option key={key} value={key}>
                                    {name}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
                        <span>History</span>
                        <select
                            value={rangeWindow}
                            onChange={(event) => setRangeWindow(event.target.value)}
                            className="min-h-10 w-full rounded-lg border border-rule bg-panel px-3 text-sm font-medium text-ink focus:border-action focus:outline-none"
                        >
                            <option value="1D">1D</option>
                            <option value="7D">7D</option>
                        </select>
                    </label>

                    <label className="grid min-w-0 gap-1.5 text-xs font-medium text-secondary">
                        <span>Virtual capital (INR)</span>
                        <input
                            inputMode="decimal"
                            value={capital}
                            onChange={(event) => setCapital(event.target.value)}
                            required
                            className="min-h-10 w-full rounded-lg border border-rule bg-panel px-3 text-sm font-medium tabular-nums text-ink focus:border-action focus:outline-none"
                        />
                    </label>

                    <button
                        type="submit"
                        disabled={busy || !backendReady || !selected || !validCapital(capital)}
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                        <Play size={14} aria-hidden="true" />
                        <span>{busy ? 'Simulating…' : 'Run backtest'}</span>
                    </button>
                </form>

                <div className="border-b border-rule/70 bg-canvas/20 px-5 py-2.5 text-xs text-secondary">
                    <strong className="font-medium text-ink">
                        {strategies.find((item) => item[0] === strategy)?.[1]}:
                    </strong>{' '}
                    {strategyDescriptions[strategy]} Whole shares; no leverage, fees, or slippage.
                </div>

                <div className="p-5">
                    {!validCapital(capital) && (
                        <p
                            role="status"
                            className="mb-4 rounded-lg border border-loss/40 bg-loss/10 px-4 py-2.5 text-xs text-loss"
                        >
                            Enter ₹1,000 to ₹1,00,00,000 with up to two decimal places.
                        </p>
                    )}
                    {error && (
                        <p
                            role="alert"
                            className="mb-4 rounded-lg border border-loss/40 bg-loss/10 px-4 py-3 text-sm text-loss"
                        >
                            {error}
                        </p>
                    )}

                    {busy && <Loading label="Simulating strategy…" />}

                    {!result && !busy && (
                        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-rule px-6 py-10 text-center">
                            <span className="mb-3 grid h-11 w-11 place-items-center rounded-xl border border-rule bg-raised text-action">
                                <Activity size={20} aria-hidden="true" />
                            </span>
                            <h3 className="text-sm font-semibold text-ink">
                                Ready to simulate a strategy
                            </h3>
                            <p className="mt-1 max-w-md text-xs leading-relaxed text-secondary">
                                Choose an instrument, strategy, historical window, and virtual
                                starting capital above, then run a backtest to compare strategy
                                returns against Buy &amp; Hold.
                            </p>
                        </div>
                    )}

                    {result && (
                        <div className="flex min-w-0 flex-col gap-5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold tracking-tight text-ink">
                                    {result.options.symbol} ·{' '}
                                    {strategies.find((item) => item[0] === result.options.strategy)?.[1]}{' '}
                                    · {result.options.range}
                                </h3>
                                <span className="font-mono text-xs tabular-nums text-secondary">
                                    {result.data.samples} recorded quotes
                                </span>
                            </div>

                            {result.data.status === 'INSUFFICIENT_DATA' ? (
                                <div
                                    role="status"
                                    className="flex flex-col items-start gap-2 rounded-lg border border-rule bg-raised/50 p-5 sm:flex-row sm:items-center"
                                >
                                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-rule bg-panel text-action">
                                        <AlertTriangle size={18} aria-hidden="true" />
                                    </span>
                                    <div>
                                        <strong className="block text-sm font-semibold text-ink">
                                            Insufficient recorded history for this strategy
                                        </strong>
                                        <p className="mt-0.5 text-xs leading-relaxed text-secondary">
                                            Only {result.data.samples} recorded samples are
                                            available. This strategy needs at least{' '}
                                            {minimumSamples(result.options.strategy)} observations
                                            to compute indicator warm-up and execution signals. No
                                            synthetic history is generated.
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {/* Strategy vs Buy & Hold Comparison Strip */}
                                    <div className="grid grid-cols-2 divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-canvas/45 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
                                        <div className="p-3.5">
                                            <span className="block text-[11px] uppercase tracking-wider text-secondary">
                                                Final equity
                                            </span>
                                            <strong className="mt-1.5 block text-lg font-semibold tabular-nums text-ink">
                                                {inr(result.data.finalEquity)}
                                            </strong>
                                        </div>
                                        <div className="border-l border-rule p-3.5 lg:border-l-0">
                                            <span className="block text-[11px] uppercase tracking-wider text-secondary">
                                                Strategy return
                                            </span>
                                            <strong
                                                className={`mt-1.5 inline-flex items-center gap-0.5 text-lg font-semibold tabular-nums ${tone(
                                                    result.data.returnPercent
                                                )}`}
                                            >
                                                {strategyRetNum > 0 && (
                                                    <ArrowUpRight size={15} aria-hidden="true" />
                                                )}
                                                {strategyRetNum < 0 && (
                                                    <ArrowDownRight size={15} aria-hidden="true" />
                                                )}
                                                {pct(result.data.returnPercent)}
                                            </strong>
                                        </div>
                                        <div className="p-3.5 sm:border-l sm:border-rule lg:border-l-0">
                                            <span className="block text-[11px] uppercase tracking-wider text-secondary">
                                                Buy &amp; hold
                                            </span>
                                            <strong
                                                className={`mt-1.5 inline-flex items-center gap-0.5 text-lg font-semibold tabular-nums ${tone(
                                                    result.data.benchmarkReturnPercent
                                                )}`}
                                            >
                                                {benchmarkRetNum > 0 && (
                                                    <ArrowUpRight size={15} aria-hidden="true" />
                                                )}
                                                {benchmarkRetNum < 0 && (
                                                    <ArrowDownRight size={15} aria-hidden="true" />
                                                )}
                                                {pct(result.data.benchmarkReturnPercent)}
                                            </strong>
                                        </div>
                                        <div className="border-l border-rule p-3.5 sm:border-b-0 sm:border-l-0">
                                            <span className="block text-[11px] uppercase tracking-wider text-secondary">
                                                Max drawdown
                                            </span>
                                            <strong className="mt-1.5 block text-lg font-semibold tabular-nums text-ink">
                                                {formatNumber(
                                                    result.data.risk.maxDrawdownPercent,
                                                    '%'
                                                )}
                                            </strong>
                                        </div>
                                        <div className="col-span-2 p-3.5 sm:col-span-2 sm:border-b-0 sm:border-l sm:border-rule lg:col-span-1 lg:border-l-0">
                                            <span className="block text-[11px] uppercase tracking-wider text-secondary">
                                                Executed fills
                                            </span>
                                            <strong className="mt-1.5 block text-lg font-semibold tabular-nums text-ink">
                                                {result.data.fills.length}
                                            </strong>
                                        </div>
                                    </div>

                                    <EquityChart equity={result.data.equity} />

                                    <p className="text-xs text-secondary">
                                        {result.data.samples} recorded prices · Signals fill at the
                                        next recorded observation; chart gaps indicate missing
                                        intervals. Open positions are marked to the last recorded
                                        price.
                                    </p>

                                    {/* Simulated Fills Table */}
                                    <div className="overflow-hidden rounded-lg border border-rule">
                                        <div className="flex items-center justify-between border-b border-rule bg-canvas/45 px-4 py-2.5">
                                            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink">
                                                Simulated fills (latest 20)
                                            </h4>
                                            <span className="font-mono text-[11px] tabular-nums text-secondary">
                                                {result.data.fills.length} total
                                            </span>
                                        </div>
                                        {result.data.fills.length === 0 ? (
                                            <p className="px-4 py-6 text-center text-xs text-secondary">
                                                No eligible trades triggered in this window.
                                            </p>
                                        ) : (
                                            <ScrollableTable label="Backtest fills">
                                                <table className="w-full border-collapse text-sm tabular-nums">
                                                    <thead>
                                                        <tr>
                                                            <th scope="col" className="pl-4">Time</th>
                                                            <th scope="col">Side</th>
                                                            <th scope="col" className="right">Shares</th>
                                                            <th scope="col" className="right pr-4">Price</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {result.data.fills
                                                            .slice(-20)
                                                            .reverse()
                                                            .map((fill, idx) => (
                                                                <tr
                                                                    key={`${fill.time}-${fill.side}-${idx}`}
                                                                    className="hover:bg-raised/50"
                                                                >
                                                                    <td className="nowrap pl-4 text-secondary">
                                                                        {dateTime(fill.time)}
                                                                    </td>
                                                                    <td>
                                                                        <span
                                                                            className={`side-tag ${fill.side.toLowerCase()}`}
                                                                        >
                                                                            {fill.side}
                                                                        </span>
                                                                    </td>
                                                                    <td className="right number font-medium text-ink">
                                                                        {fill.quantity}
                                                                    </td>
                                                                    <td className="right number pr-4 font-semibold text-ink">
                                                                        {inr(fill.price)}
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                    </tbody>
                                                </table>
                                            </ScrollableTable>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}
