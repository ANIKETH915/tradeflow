import { useState } from 'react';
import { account, sampleHistory, summarize } from './samplePortfolio.js';
import { START_CASH, percent, rupees, rupeesExact, signed, toneOf } from './sampleMarket.js';
import { line, scale, useSeen, useWidth } from './parts.jsx';

const totals = summarize(account);
const history = sampleHistory(totals.total);
const periods = { '7D': 7 * 4 + 1, '30D': history.length };
const figures = [
    ['Available cash', rupeesExact(totals.available), 'Not tied to an order'],
    ['Reserved cash', rupeesExact(totals.reserved), 'For a limit buy order'],
    ['Holdings value', rupeesExact(totals.value), '2 Apple, 1 Google'],
    ['Realised profit', signed(totals.realized), 'From shares sold'],
    ['Unrealised profit', signed(totals.unrealized), 'On shares still held'],
    ['Starting balance', rupeesExact(START_CASH), 'Added at sign-up'],
];

function ValueChart() {
    const [period, setPeriod] = useState('30D');
    const [at, setAt] = useState(null);
    const [box, width] = useWidth(560);
    const values = history.slice(-periods[period]);
    const height = Math.round(Math.max(230, Math.min(400, width * .52)));
    const bottom = height - 30;
    const y = scale([...values, START_CASH], 16, bottom, .08);
    const x = i => i / (values.length - 1) * (width - 6) + 1;
    const path = line(values.map((value, i) => [x(i), y(value)]));
    const shown = at === null ? values.length - 1 : Math.min(at, values.length - 1);
    const days = Math.round((values.length - 1 - shown) / 4 * 10) / 10;

    function inspect(event) {
        const area = event.currentTarget.getBoundingClientRect();
        setAt(Math.max(0, Math.min(values.length - 1, Math.round((event.clientX - area.left) / area.width * (values.length - 1)))));
    }

    return (
        <div className="lp-value-chart">
            <div className="lp-value-head">
                <p><strong>{rupees(values[shown])}</strong> <span>{days ? `${days} days ago` : 'Now'}</span></p>
                <div className="lp-switch" role="group" aria-label="Performance period">
                    {Object.keys(periods).map(name => (
                        <button type="button" key={name} aria-pressed={period === name} aria-label={`Last ${parseInt(name)} days`}
                            onClick={() => { setPeriod(name); setAt(null); }}>{name}</button>
                    ))}
                </div>
            </div>
            <div ref={box}>
                <svg className="lp-chart" viewBox={`0 0 ${width} ${height}`} role="img" onPointerMove={inspect} onPointerDown={inspect} onPointerLeave={() => setAt(null)}
                    aria-label={`Sample account value over ${parseInt(period)} days, from ${rupees(values[0])} to ${rupees(values.at(-1))}`}>
                    <defs>
                        <linearGradient id="lp-value-fill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor="var(--blue)" stopOpacity=".26" /><stop offset="1" stopColor="var(--green)" stopOpacity=".03" />
                        </linearGradient>
                    </defs>
                    {y.ticks(5).map(value => <line key={value} className="lp-grid-line" x1="0" x2={width} y1={y(value)} y2={y(value)} />)}
                    {[0, .2, .4, .6, .8, 1].map(part => <line key={part} className="lp-grid-line" x1={1 + part * (width - 2)} x2={1 + part * (width - 2)} y1="8" y2={bottom} />)}
                    <g key={period} className="lp-draw">
                        <path d={`${path}L${x(values.length - 1)} ${bottom}L${x(0)} ${bottom}Z`} fill="url(#lp-value-fill)" />
                        <path className="lp-price" d={path} />
                    </g>
                    <line className="lp-baseline" x1="0" x2={width} y1={y(START_CASH)} y2={y(START_CASH)} />
                    <circle className="lp-dot" cx={x(shown)} cy={y(values[shown])} r="5" />
                    <text x="0" y={height - 6}>{parseInt(period)} days ago</text>
                    <text x={width} y={height - 6} textAnchor="end">Now</text>
                </svg>
            </div>
            <ul className="lp-legend"><li data-line="blue">Account value</li><li data-line="base">Starting balance</li></ul>
        </div>
    );
}

export default function PortfolioStory() {
    const [ref, seen] = useSeen();
    return (
        <div className="lp-card lp-portfolio" ref={ref} data-seen={seen}>
            <div className="lp-portfolio-figures">
                <p className="lp-small">Total account value</p>
                <p className="lp-total">{rupeesExact(totals.total)} <span data-tone={toneOf(totals.gain)}>({percent(totals.gain)})</span></p>
                <dl>
                    {figures.map(([label, value, note]) => (
                        <div key={label}>
                            <dt>{label}</dt>
                            <dd data-tone={value.startsWith('+') ? 'up' : undefined}>{value}</dd>
                            <dd className="lp-note">{note}</dd>
                        </div>
                    ))}
                </dl>
                <div className="lp-allocation" aria-hidden="true">
                    {totals.allocation.map((part, i) => <i key={part.label} data-part={i} style={{ flexGrow: part.share }} />)}
                </div>
                <ul className="lp-allocation-key" aria-label="Account allocation">
                    {totals.allocation.map((part, i) => <li key={part.label} data-part={i}>{part.label} <b>{part.share.toFixed(1)}%</b></li>)}
                </ul>
            </div>
            <ValueChart />
        </div>
    );
}
