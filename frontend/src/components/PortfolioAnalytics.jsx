import { useEffect, useState } from 'react';
import {
    Activity,
    ArrowDownRight,
    ArrowUpRight,
    BarChart3,
    Download,
    PieChart,
    RefreshCw,
    TrendingUp,
    Wallet,
} from 'lucide-react';
import { Loading, Notice } from './Feedback.jsx';
import { getAnalytics, downloadAnalytics } from '../services/portfolioAnalyticsApi.js';
import { portfolioPlot } from '../utils/portfolioChart.js';
import { dateTime, inr, pct, signedMoney, tone } from '../utils/format.js';

const ranges = ['1D', '7D', '30D'];
const HOLDING_PALETTE = [
    '#5b9cf6',
    '#e0b467',
    '#b58af0',
    '#eb7f74',
    '#3cc4b6',
    '#94b86b',
];

function PerformanceChart({ history }) {
    const [hoveredIndex, setHoveredIndex] = useState(null);
    const plot = portfolioPlot(history);
    const validHoverIndex =
        hoveredIndex != null && plot && plot.points[hoveredIndex] ? hoveredIndex : null;

    if (!plot) {
        return (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <span className="mb-3 grid h-11 w-11 place-items-center rounded-xl border border-rule bg-raised text-action">
                    <Activity size={20} aria-hidden="true" />
                </span>
                <strong className="text-sm font-semibold text-ink">
                    Waiting for recorded history
                </strong>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-secondary">
                    Portfolio snapshots are captured automatically while the simulator is running.
                    No synthetic backfill is generated.
                </p>
            </div>
        );
    }

    const ticks = Array.from({ length: 5 }, (_, index) => ({
        y: 12 + index * 49,
        value: plot.max - ((plot.max - plot.min) * index) / 4,
    }));

    const keyPoints = plot.points.filter(
        (point, index) =>
            index === 0 ||
            index === plot.points.length - 1 ||
            point.time - plot.points[index - 1].time > 900000 ||
            plot.points[index + 1].time - point.time > 900000
    );

    const activePoint =
        validHoverIndex != null ? plot.points[validHoverIndex] : null;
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
        <div className="px-4 pt-3 pb-4 sm:px-5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-secondary">
                    {activePoint
                        ? `Sample · ${dateTime(new Date(activePoint.time).toISOString())}`
                        : `Latest recorded · ${dateTime(new Date(latestPoint.time).toISOString())}`}
                </span>
                <strong className="font-semibold text-ink">
                    {inr(activePoint ? activePoint.value : latestPoint.value)}
                </strong>
            </div>

            <div className="flex h-[245px] min-w-0 gap-3 sm:h-[275px]">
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
                        aria-label="Recorded portfolio net worth over time"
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

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-rule/70 pt-2.5 text-[11px] text-secondary tabular-nums">
                <span>{dateTime(new Date(plot.first).toISOString())}</span>
                <span className="text-center">
                    {plot.points.length} recorded {plot.points.length === 1 ? 'sample' : 'samples'} · Gaps
                    indicate missing intervals
                </span>
                <span>{dateTime(new Date(plot.last).toISOString())}</span>
            </div>
        </div>
    );
}

function AllocationDonutCard({ current }) {
    const [hovered, setHovered] = useState(null);
    const items = [
        {
            key: 'CASH',
            label: 'Available cash',
            marketValue: Math.max(0, Number(current.current.cashBalance) || 0),
            percent: current.cashPercent == null ? null : Number(current.cashPercent),
            color: 'var(--accent)',
        },
        ...(current.allocation ?? []).map((item, idx) => ({
            key: item.symbol,
            label: item.symbol,
            marketValue: Math.max(0, Number(item.marketValue) || 0),
            percent: item.percent == null ? null : Number(item.percent),
            color: HOLDING_PALETTE[idx % HOLDING_PALETTE.length],
        })),
    ];

    const totalValue = items.reduce((sum, item) => sum + item.marketValue, 0);
    const visible = items.filter((item) => item.marketValue > 0);
    const radius = 68;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    const arcs = visible.map((seg) => {
        const fraction = totalValue > 0 ? seg.marketValue / totalValue : 0;
        const length = fraction * circumference;
        const gap = visible.length > 1 ? Math.min(3, length * 0.25) : 0;
        const dashLength = Math.max(0, length - gap);
        const offset = -cumulative;
        cumulative += length;
        return {
            ...seg,
            displayPct: Number.isFinite(seg.percent) ? seg.percent.toFixed(1) : (fraction * 100).toFixed(1),
            dashArray: `${dashLength} ${circumference}`,
            dashOffset: offset,
        };
    });

    const active = hovered ? arcs.find((seg) => seg.key === hovered) : null;
    const ariaSummary = arcs.length
        ? arcs.map((seg) => `${seg.label} ${seg.displayPct} percent`).join(', ')
        : 'Available cash 100 percent';

    return (
        <section className="panel flex min-w-0 flex-col overflow-hidden rounded-xl border border-rule bg-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div className="flex items-center gap-2">
                    <PieChart size={15} className="text-action" aria-hidden="true" />
                    <h2 className="text-sm font-semibold tracking-tight text-ink">
                        Asset allocation
                    </h2>
                </div>
                <span className="rounded border border-rule bg-raised px-2 py-0.5 font-mono text-[11px] tabular-nums text-secondary">
                    {current.allocation?.length
                        ? `${current.allocation.length} ${
                              current.allocation.length === 1 ? 'stock' : 'stocks'
                          }`
                        : '100% cash'}
                </span>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-5 px-5 py-5 sm:flex-row sm:items-center">
                <div className="relative mx-auto flex h-44 w-44 shrink-0 items-center justify-center sm:mx-0">
                    <svg
                        viewBox="0 0 172 172"
                        className="h-full w-full -rotate-90"
                        role="img"
                        aria-label={`Asset allocation donut chart: ${ariaSummary}`}
                    >
                        <circle
                            cx="86"
                            cy="86"
                            r={radius}
                            fill="none"
                            stroke="var(--surface-2)"
                            strokeWidth="16"
                        />
                        <circle
                            cx="86"
                            cy="86"
                            r={54}
                            fill="none"
                            stroke="var(--line)"
                            strokeWidth="1"
                            opacity="0.45"
                        />
                        {arcs.map((arc) => {
                            const isLit = !hovered || hovered === arc.key;
                            return (
                                <circle
                                    key={arc.key}
                                    cx="86"
                                    cy="86"
                                    r={radius}
                                    fill="none"
                                    stroke={arc.color}
                                    strokeWidth={hovered === arc.key ? '18' : '16'}
                                    strokeDasharray={arc.dashArray}
                                    strokeDashoffset={arc.dashOffset}
                                    opacity={isLit ? 1 : 0.32}
                                    className="cursor-pointer transition-opacity"
                                    onMouseEnter={() => setHovered(arc.key)}
                                    onMouseLeave={() => setHovered(null)}
                                >
                                    <title>
                                        {arc.label}: {inr(arc.marketValue)} ({arc.displayPct}%)
                                    </title>
                                </circle>
                            );
                        })}
                    </svg>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
                        <span className="max-w-full truncate text-[10px] font-medium uppercase tracking-wider text-secondary">
                            {active ? active.label : 'Portfolio'}
                        </span>
                        <strong className="mt-0.5 text-xs font-semibold tracking-tight tabular-nums text-ink sm:text-sm">
                            {inr(active ? active.marketValue : current.current.netWorth)}
                        </strong>
                        {active && (
                            <span className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-action">
                                {active.displayPct}%
                            </span>
                        )}
                    </div>
                </div>

                <div className="grid min-w-0 flex-1 gap-1.5">
                    {items.map((item) => {
                        const isActive = hovered === item.key;
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onMouseEnter={() => setHovered(item.key)}
                                onMouseLeave={() => setHovered(null)}
                                onFocus={() => setHovered(item.key)}
                                onBlur={() => setHovered(null)}
                                className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    isActive ? 'bg-raised' : 'hover:bg-raised/55'
                                }`}
                            >
                                <span className="flex min-w-0 items-center gap-2">
                                    <span
                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                        style={{ backgroundColor: item.color }}
                                        aria-hidden="true"
                                    />
                                    <span className="truncate font-medium text-ink">
                                        {item.label}
                                    </span>
                                </span>
                                <span className="flex shrink-0 items-center gap-2.5 tabular-nums">
                                    <span className="text-secondary">{inr(item.marketValue)}</span>
                                    <strong className="w-11 text-right font-semibold text-ink">
                                        {item.percent == null ? '—' : `${Number(item.percent).toFixed(1)}%`}
                                    </strong>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}

function TradePerformanceCard({ current }) {
    const { stats, bestRealizedSymbol } = current;
    const sellCount = Number(stats.sellTrades) || 0;
    const wins = Number(stats.wins) || 0;
    const losses = Number(stats.losses) || 0;
    const breakeven = Number(stats.breakeven) || 0;
    const winWidth = sellCount > 0 ? (wins / sellCount) * 100 : 0;
    const lossWidth = sellCount > 0 ? (losses / sellCount) * 100 : 0;
    const flatWidth = sellCount > 0 ? (breakeven / sellCount) * 100 : 0;

    return (
        <section className="panel flex min-w-0 flex-col overflow-hidden rounded-xl border border-rule bg-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div className="flex items-center gap-2">
                    <BarChart3 size={15} className="text-action" aria-hidden="true" />
                    <h2 className="text-sm font-semibold tracking-tight text-ink">
                        Trade performance
                    </h2>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-secondary">
                    {Number(stats.totalTrades).toLocaleString('en-IN')} executed
                </span>
            </div>

            {stats.totalTrades === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                    <strong className="text-sm font-semibold text-ink">
                        No executed trades yet
                    </strong>
                    <p className="mt-1 max-w-sm text-xs leading-relaxed text-secondary">
                        Complete simulated buy and sell trades in Market &amp; trade to track win
                        rate, realized outcomes, and top-performing symbols.
                    </p>
                </div>
            ) : (
                <div className="flex flex-1 flex-col justify-between px-5 py-4">
                    <div>
                        <div className="mb-2 flex items-center justify-between text-xs">
                            <span className="font-medium text-ink">Closed sell outcomes</span>
                            <span className="tabular-nums text-secondary">
                                {sellCount} {sellCount === 1 ? 'closed sell' : 'closed sells'}
                            </span>
                        </div>
                        <div
                            className="flex h-2.5 w-full overflow-hidden rounded-full bg-raised"
                            aria-hidden="true"
                        >
                            {sellCount > 0 && (
                                <>
                                    <div
                                        className="bg-gain transition-all"
                                        style={{ width: `${winWidth}%` }}
                                    />
                                    <div
                                        className="bg-secondary/50 transition-all"
                                        style={{ width: `${flatWidth}%` }}
                                    />
                                    <div
                                        className="bg-loss transition-all"
                                        style={{ width: `${lossWidth}%` }}
                                    />
                                </>
                            )}
                        </div>
                        <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs tabular-nums">
                            <div className="rounded-md border border-rule bg-canvas/55 px-2.5 py-2">
                                <span className="block text-[11px] text-secondary">Profitable</span>
                                <strong className="mt-0.5 block text-sm font-semibold text-gain">
                                    {wins}
                                </strong>
                            </div>
                            <div className="rounded-md border border-rule bg-canvas/55 px-2.5 py-2">
                                <span className="block text-[11px] text-secondary">Losing</span>
                                <strong className="mt-0.5 block text-sm font-semibold text-loss">
                                    {losses}
                                </strong>
                            </div>
                            <div className="rounded-md border border-rule bg-canvas/55 px-2.5 py-2">
                                <span className="block text-[11px] text-secondary">Break-even</span>
                                <strong className="mt-0.5 block text-sm font-semibold text-ink">
                                    {breakeven}
                                </strong>
                            </div>
                        </div>
                    </div>

                    <div className="mt-4 divide-y divide-rule/70 border-t border-rule/80 text-xs tabular-nums">
                        <div className="flex items-center justify-between py-2.5">
                            <span className="text-secondary">Sell-trade win rate</span>
                            <strong className="font-semibold text-ink">
                                {stats.winRate == null ? '—' : `${stats.winRate}%`}
                            </strong>
                        </div>
                        <div className="flex items-center justify-between py-2.5">
                            <span className="text-secondary">Top realized P&amp;L symbol</span>
                            <strong
                                className={`font-semibold ${
                                    bestRealizedSymbol ? tone(bestRealizedSymbol.realizedPnl) : 'text-ink'
                                }`}
                            >
                                {bestRealizedSymbol
                                    ? `${bestRealizedSymbol.symbol} · ${signedMoney(
                                          bestRealizedSymbol.realizedPnl
                                      )}`
                                    : '—'}
                            </strong>
                        </div>
                    </div>
                </div>
            )}

            <div className="border-t border-rule bg-canvas/45 px-5 py-2.5 text-[11px] text-secondary">
                Lifetime statistics. Win rate counts profitable sells divided by all closed sells.
            </div>
        </section>
    );
}

export default function PortfolioAnalytics({ token, portfolio, backendReady = true, onLogout }) {
    const [range, setRange] = useState('7D');
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [exportNotice, setExportNotice] = useState('');
    const [loading, setLoading] = useState(true);
    const [revision, setRevision] = useState(0);
    const [exporting, setExporting] = useState(false);

    const accountKey = `${portfolio?.netWorth ?? ''}|${portfolio?.realizedPnl ?? ''}|${
        portfolio?.holdings?.length ?? 0
    }`;

    useEffect(() => {
        if (!backendReady) {
            setLoading(false);
            return undefined;
        }
        const controller = new AbortController();
        let active = true;
        setLoading(true);
        setError('');
        getAnalytics(token, range, controller.signal)
            .then((result) => {
                if (active) setData(result);
            })
            .catch((failure) => {
                if (!active || failure.name === 'AbortError') return;
                if (failure.status === 401) {
                    onLogout('Your session expired. Please sign in again.');
                } else {
                    setError(failure.message);
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
            controller.abort();
        };
    }, [token, range, accountKey, revision, onLogout, backendReady]);

    async function exportReport(report) {
        if (exporting || !backendReady) return;
        setExporting(true);
        setError('');
        setExportNotice('');
        try {
            const result = await downloadAnalytics(token, report, range);
            if (result?.truncated) {
                setExportNotice(
                    'Trades CSV reached the 1,000-row cap. Only the latest 1,000 executions were exported.'
                );
            }
        } catch (failure) {
            if (failure.status === 401) {
                onLogout('Your session expired. Please sign in again.');
            } else {
                setError(failure.message);
            }
        } finally {
            setExporting(false);
        }
    }

    const current = data;
    const rangeSwitching = Boolean(current && current.range !== range && loading);
    const returnNum = Number(current?.returnPercent) || 0;

    return (
        <div className="flex min-w-0 flex-col gap-5" aria-busy={loading}>
            {/* Compact Header + Toolbar */}
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                        Performance
                    </h1>
                    <p className="mt-0.5 text-xs text-secondary sm:text-sm">
                        {loading && !current
                            ? 'Loading recorded analytics…'
                            : loading
                              ? 'Refreshing recorded analytics…'
                              : current
                                ? `Recorded account performance as of ${dateTime(current.asOf)}`
                                : 'Recorded account performance and executed trade statistics.'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div
                        className="inline-flex rounded-lg border border-rule bg-panel p-0.5"
                        role="group"
                        aria-label="History range"
                    >
                        {ranges.map((option) => (
                            <button
                                key={option}
                                type="button"
                                aria-pressed={range === option}
                                onClick={() => setRange(option)}
                                className={`min-h-8 rounded-md px-3 text-xs font-semibold transition-colors ${
                                    range === option
                                        ? 'bg-action text-action-ink'
                                        : 'text-secondary hover:text-ink'
                                }`}
                            >
                                {option}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-raised disabled:opacity-50"
                        disabled={loading || !backendReady}
                        onClick={() => {
                            if (backendReady) setRevision((value) => value + 1);
                        }}
                    >
                        <RefreshCw
                            size={14}
                            className={loading ? 'spin' : ''}
                            aria-hidden="true"
                        />
                        <span>Refresh</span>
                    </button>

                    <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-raised disabled:opacity-50"
                        disabled={exporting || !backendReady}
                        onClick={() => exportReport('portfolio')}
                    >
                        <Download size={14} aria-hidden="true" />
                        <span>{exporting ? 'Exporting…' : 'Portfolio CSV'}</span>
                    </button>

                    <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rule bg-panel px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-raised disabled:opacity-50"
                        disabled={exporting || !backendReady}
                        onClick={() => exportReport('trades')}
                        title="Latest 1,000 executed trades"
                    >
                        <Download size={14} aria-hidden="true" />
                        <span>{exporting ? 'Exporting…' : 'Trades CSV'}</span>
                    </button>
                </div>
            </div>

            {error && (
                <Notice error>
                    {current && current.range !== range
                        ? `Could not load ${range} analytics (${error}) — showing ${current.range}.`
                        : error}
                </Notice>
            )}

            <Notice>{exportNotice}</Notice>

            {!current && loading && <Loading label="Loading portfolio analytics…" />}

            {current && (
                <>
                    {/* Financial Summary Strip */}
                    <section
                        aria-label="Financial summary"
                        className="grid min-w-0 grid-cols-1 divide-y divide-rule overflow-hidden rounded-xl border border-rule bg-panel sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x"
                    >
                        <div className="flex min-w-0 flex-col justify-between bg-raised/45 p-4 sm:col-span-2 lg:col-span-1">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-secondary">
                                <Wallet size={13} className="text-action" aria-hidden="true" />
                                Portfolio value
                            </span>
                            <strong className="mt-2 block truncate text-2xl font-semibold tracking-tight tabular-nums text-ink">
                                {inr(current.current.netWorth)}
                            </strong>
                            <small className="mt-1 text-xs text-secondary">Virtual account</small>
                        </div>

                        <div className="flex min-w-0 flex-col justify-between p-4 sm:border-t sm:border-rule lg:border-t-0">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-secondary">
                                <TrendingUp size={13} className="text-action" aria-hidden="true" />
                                Return (ROI)
                            </span>
                            <strong
                                className={`mt-2 inline-flex items-center gap-1 text-xl font-semibold tracking-tight tabular-nums ${tone(
                                    current.returnPercent
                                )}`}
                            >
                                {returnNum > 0 && <ArrowUpRight size={16} aria-hidden="true" />}
                                {returnNum < 0 && <ArrowDownRight size={16} aria-hidden="true" />}
                                {pct(current.returnPercent)}
                            </strong>
                            <small className="mt-1 text-xs text-secondary">
                                From ₹1,00,000 capital
                            </small>
                        </div>

                        <div className="flex min-w-0 flex-col justify-between p-4 sm:border-l sm:border-t sm:border-rule lg:border-l-0 lg:border-t-0">
                            <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                Realized P&amp;L
                            </span>
                            <strong
                                className={`mt-2 block truncate text-xl font-semibold tracking-tight tabular-nums ${tone(
                                    current.current.realizedPnl
                                )}`}
                            >
                                {signedMoney(current.current.realizedPnl)}
                            </strong>
                            <small className="mt-1 text-xs text-secondary">Executed sales</small>
                        </div>

                        <div className="flex min-w-0 flex-col justify-between p-4 sm:border-t sm:border-rule lg:border-t-0">
                            <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                Unrealized P&amp;L
                            </span>
                            <strong
                                className={`mt-2 block truncate text-xl font-semibold tracking-tight tabular-nums ${tone(
                                    current.current.unrealizedPnl
                                )}`}
                            >
                                {signedMoney(current.current.unrealizedPnl)}
                            </strong>
                            <small className="mt-1 text-xs text-secondary">Open positions</small>
                        </div>

                        <div className="flex min-w-0 flex-col justify-between p-4 sm:border-l sm:border-t sm:border-rule lg:border-l-0 lg:border-t-0">
                            <span className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                                Sell win rate
                            </span>
                            <strong className="mt-2 block truncate text-xl font-semibold tracking-tight tabular-nums text-ink">
                                {current.stats.winRate == null ? '—' : `${current.stats.winRate}%`}
                            </strong>
                            <small className="mt-1 text-xs text-secondary">
                                {current.stats.sellTrades} closed{' '}
                                {current.stats.sellTrades === 1 ? 'sell' : 'sells'}
                            </small>
                        </div>
                    </section>

                    {/* Primary Chart — Portfolio Net Worth */}
                    <section className="panel min-w-0 overflow-hidden rounded-xl border border-rule bg-panel">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                            <div>
                                <h2 className="text-sm font-semibold tracking-tight text-ink">
                                    Portfolio performance ({current.range})
                                    {rangeSwitching ? ` · Loading ${range}…` : ''}
                                </h2>
                                <p className="text-xs text-secondary">
                                    Recorded virtual net worth over time · Hover to inspect samples
                                </p>
                            </div>
                            <span className="rounded border border-rule bg-raised px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-secondary">
                                Simulated INR
                            </span>
                        </div>
                        <PerformanceChart history={current.history} />
                    </section>

                    {/* Asset Allocation Donut + Trade Performance */}
                    <div className="grid min-w-0 grid-cols-1 items-stretch gap-5 min-[1080px]:grid-cols-2">
                        <AllocationDonutCard current={current} />
                        <TradePerformanceCard current={current} />
                    </div>

                    <p className="text-xs text-secondary">
                        Simulated prices only · History retained for 30 days · Trades CSV includes
                        the latest 1,000 executions.
                    </p>
                </>
            )}
        </div>
    );
}
