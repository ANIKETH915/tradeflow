import { useEffect, useState } from 'react';
import { useBackendReadiness } from '../../context/BackendReadinessContext.jsx';
import { api, request } from '../../services/api.js';
import { sma } from './indicators.js';
import { DAY_STEPS, STOCKS, candles, percent, rupees, rupeesExact, samplePrices, toneOf } from './sampleMarket.js';
import StockMark from './StockMark.jsx';
import { line, scale, useWidth } from './parts.jsx';

const ranges = { '1D': ['Last 24 hours', '15M', 3, DAY_STEPS], '7D': ['Last 7 days', '1H', 12, DAY_STEPS * 7] };
const clock = {
    '1D': new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }),
    '7D': new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric' }),
};

function sampleView(symbol, range) {
    const [, , size, count] = ranges[range];
    const bars = candles(samplePrices(symbol).slice(-count), size);
    const when = range === '1D'
        ? i => `${Math.round((bars.length - 1 - i) / 4 * 10) / 10} h earlier`
        : i => `${Math.round((bars.length - 1 - i) / 24 * 10) / 10} days earlier`;
    return { bars, when: i => (i === bars.length - 1 ? 'Latest price' : when(i)) };
}

/** TradeFlow's own simulated prices when the server is ready, sample prices until then. */
function useSimulatedMarket(range) {
    const { ready } = useBackendReadiness();
    const [loaded, setLoaded] = useState({});
    const wanted = ready && !loaded[range];

    useEffect(() => {
        if (!wanted) return;
        const controller = new AbortController();
        const { signal } = controller;
        const query = new URLSearchParams({ range, interval: ranges[range][1] });
        Promise.all([
            api.market(signal),
            ...STOCKS.map(({ symbol }) => request(`/market/stocks/${symbol}/history?${query}`, { signal })),
        ]).then(([quotes, ...charts]) => {
            // A server that has only just started has too little history to draw.
            if (charts.some(chart => chart.bars.length < 24)) return;
            const bars = Object.fromEntries(charts.map((chart, i) => [STOCKS[i].symbol, chart.bars]));
            setLoaded(old => ({
                ...old, [range]: { bars, quotes: Object.fromEntries(quotes.map(stock => [stock.symbol, stock])) },
            }));
        }).catch(() => { /* Sample prices stay in place. */ });
        return () => controller.abort();
    }, [wanted, range]);

    return loaded;
}

function Callout({ x, y, width, label, value, below }) {
    const w = Math.max(label.length, value.length) * 7.6 + 24;
    const left = Math.max(2, Math.min(width - w - 2, x - w / 2));
    const top = below ? y + 13 : y - 57;
    return (
        <g className="lp-callout">
            <circle cx={x} cy={y} r="4.5" />
            <rect x={left} y={top} width={w} height="44" rx="7" />
            <text x={left + w / 2} y={top + 18}>{label}</text>
            <text x={left + w / 2} y={top + 35} className="lp-strong">{value}</text>
        </g>
    );
}

function MarketChart({ name, bars, when }) {
    const [box, width] = useWidth(1160);
    const [at, setAt] = useState(null);
    const height = Math.round(Math.max(270, Math.min(660, width * .33)));
    const top = 66;
    const bottom = height - 60;
    const right = width < 560 ? width : width - 74;
    const closes = bars.map(bar => bar.close);
    const y = scale(bars.flatMap(bar => [bar.high, bar.low]), top, bottom, .04);
    const x = i => 1 + i / Math.max(1, bars.length - 1) * (right - 2);
    const average = sma(closes, 20);
    const low = closes.indexOf(Math.min(...closes));
    const high = closes.indexOf(Math.max(...closes));
    const path = line(closes.map((value, i) => [x(i), y(value)]));
    const shown = at === null ? null : Math.min(at, bars.length - 1);

    function inspect(event) {
        const area = event.currentTarget.getBoundingClientRect();
        setAt(Math.max(0, Math.min(bars.length - 1, Math.round((event.clientX - area.left) / area.width * width / right * (bars.length - 1)))));
    }
    function step(event) {
        const move = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
        if (!move) return;
        event.preventDefault();
        setAt(old => Math.max(0, Math.min(bars.length - 1, (old ?? bars.length - 1) + move)));
    }

    return (
        <div ref={box} className="lp-market-chart">
            <svg className="lp-chart" viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0} aria-label={`${name} price chart. Use the arrow keys to read each price.`}
                aria-valuemin={0} aria-valuemax={bars.length - 1} aria-valuenow={shown ?? bars.length - 1}
                aria-valuetext={`${when(shown ?? bars.length - 1)}, ${rupeesExact(closes[shown ?? bars.length - 1])}`}
                onPointerMove={inspect} onPointerDown={inspect} onPointerLeave={() => setAt(null)} onKeyDown={step} onBlur={() => setAt(null)}>
                <defs>
                    <linearGradient id="lp-market-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="var(--blue)" stopOpacity=".24" />
                        <stop offset="1" stopColor="var(--blue)" stopOpacity="0" />
                    </linearGradient>
                </defs>
                {y.ticks(5).map(value => (
                    <g key={value} className="lp-grid">
                        <line x1="0" x2={right} y1={y(value)} y2={y(value)} />
                        {right < width && <text x={width} y={y(value) + 4} textAnchor="end">{rupees(value)}</text>}
                    </g>
                ))}
                <g key={name + bars.length} className="lp-draw">
                    <path d={`${path}L${x(bars.length - 1)} ${bottom + 16}L${x(0)} ${bottom + 16}Z`} fill="url(#lp-market-fill)" />
                    <path className="lp-ranges" d={bars.map((bar, i) => `M${x(i).toFixed(1)} ${y(bar.high).toFixed(1)}V${y(bar.low).toFixed(1)}`).join('')} />
                    <path className="lp-average" d={line(average.flatMap((value, i) => (value === null ? [] : [[x(i), y(value)]])))} />
                    <path className="lp-price" d={path} />
                </g>
                {shown === null ? (
                    <>
                        <Callout x={x(low)} y={y(closes[low])} width={right} label="Low" value={rupees(closes[low])} below />
                        <Callout x={x(high)} y={y(closes[high])} width={right} label="High" value={rupees(closes[high])} />
                    </>
                ) : (
                    <>
                        <line className="lp-cursor" x1={x(shown)} x2={x(shown)} y1="8" y2={bottom + 16} />
                        <Callout x={x(shown)} y={y(closes[shown])} width={right} label={when(shown)} value={rupeesExact(closes[shown])} />
                    </>
                )}
            </svg>
        </div>
    );
}

/** Everything the landing page shows about prices, so that the page asks the server only once. */
export function useLandingMarket() {
    const [symbol, setSymbol] = useState('AAPL');
    const [chosen, setRange] = useState('7D');
    const loaded = useSimulatedMarket(chosen);
    // While the other period loads, keep the current chart instead of flashing sample prices.
    const range = !loaded[chosen] && Object.keys(loaded)[0] || chosen;
    const live = loaded[range];
    function of(name) {
        const path = samplePrices(name);
        const quote = live?.quotes[name];
        return {
            price: live ? quote?.price ?? live.bars[name].at(-1).close : path.at(-1),
            last: live ? quote?.lastChangePercent ?? 0 : (path.at(-1) / path.at(-2) - 1) * 100,
            ...(live ? { bars: live.bars[name] } : sampleView(name, range)),
        };
    }
    return { symbol, setSymbol, chosen, setRange, range, live: Boolean(live), of };
}

export default function MarketExplorer({ market }) {
    const { symbol, setSymbol, chosen, setRange, range, live } = market;
    const { bars, when = i => clock[range].format(new Date(bars[i].start)) } = market.of(symbol);
    const view = { bars, when };
    const stock = STOCKS.find(item => item.symbol === symbol);
    const first = view.bars[0].open;
    const change = (view.bars.at(-1).close - first) / first * 100;

    return (
        <div className="lp-card lp-market">
            <div className="lp-stocks" role="group" aria-label="Choose a stock">
                {STOCKS.map(item => {
                    const { price, last } = market.of(item.symbol);
                    return (
                        <button type="button" key={item.symbol} aria-pressed={symbol === item.symbol} onClick={() => setSymbol(item.symbol)}>
                            <StockMark symbol={item.symbol} />
                            <span>
                                <b>{item.name}</b>
                                <small><span>{item.symbol} · </span>{rupees(price)} <i data-tone={toneOf(last)}>{percent(last)}</i></small>
                            </span>
                        </button>
                    );
                })}
            </div>
            <div className="lp-market-bar">
                <p aria-live="polite">
                    <b>{stock.name}</b> <strong>{rupeesExact(view.bars.at(-1).close)}</strong>{' '}
                    <span data-tone={toneOf(change)}>{percent(change)}</span> {ranges[range][0].toLowerCase()}
                </p>
                <div className="lp-switch" role="group" aria-label="Chart period">
                    {Object.keys(ranges).map(name => (
                        <button type="button" key={name} aria-pressed={chosen === name} aria-label={ranges[name][0]} onClick={() => setRange(name)}>{name}</button>
                    ))}
                </div>
            </div>
            <MarketChart name={stock.name} {...view} />
            <div className="lp-market-foot">
                <ul className="lp-legend">
                    <li data-line="blue">Price</li><li data-line="green">20-period average</li><li data-line="range">High to low</li>
                </ul>
                <p>{live
                    ? 'Simulated prices in rupees, not live exchange quotes.'
                    : 'Sample prices in rupees, not live exchange quotes.'}</p>
            </div>
        </div>
    );
}
