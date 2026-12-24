import { useMemo, useState } from 'react';

import PauseMark, { pauseText } from './PauseMark.jsx';
import { placePauses } from '../utils/chartView.js';
import { Segment } from './PageParts.jsx';
import { useTextWidth } from '../hooks/useOverview.js';
import { hidden, inr, pct, signedMoney, tone } from '../utils/format.js';
import { axisLabels, deepestFall, equityPoints, layoutEquity, lengthOf } from '../utils/equity.js';
import { startingCapital, thin, ticks, valueDomain } from '../utils/overview.js';

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const full = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const TOP = 26;
/** Height of the label under the lowest point, clear of the pause marks on the time axis. */
const LABEL = 32;
const DAY = 86400000;

function Plot({ points, fall, capital, hide, mode }) {
    const [ref, width] = useTextWidth(720);
    const [at, setAt] = useState(null);
    const height = Math.round(Math.max(230, Math.min(380, width * .42)));
    const bottom = height - 30;
    const right = width - (hide ? 8 : 78);
    const { min, max, showCapital } = valueDomain(points, capital, LABEL / (bottom - TOP));
    const y = value => bottom - (value - min) / (max - min) * (bottom - TOP);
    const { runs, place, breaks } = useMemo(() => layoutEquity(points, right - 8, mode), [points, right, mode]);
    const x = point => 8 + place(point);
    const lines = runs.map(run => thin(run, Math.max(8, Math.round(700 * run.length / points.length))));
    const path = line => line.map((point, index) => `${index ? 'L' : 'M'}${x(point).toFixed(1)} ${y(point.value).toFixed(1)}`).join('');
    const under = line => `${path(line)}L${x(line.at(-1)).toFixed(1)} ${bottom}L${x(line[0]).toFixed(1)} ${bottom}Z`;
    const middle = pause => 8 + (pause.left + pause.right) / 2;
    const low = points.reduce((a, b) => (b.value < a.value ? b : a));
    const high = points.reduce((a, b) => (b.value > a.value ? b : a));
    const last = points.at(-1);
    const active = at === null ? null : points[Math.min(at, points.length - 1)];
    const resumed = active && breaks.find(pause => pause.to === active.time);
    const short = last.time - points[0].time < 1.5 * DAY;
    const labels = axisLabels(thin(points, 400), place, right - 8, time => (short ? clock : day).format(time), short ? 78 : 64);
    const anchor = point => (x(point) < 90 ? 'start' : x(point) > right - 90 ? 'end' : 'middle');
    const axis = ticks(min, max, 5);
    const label = axis.length > 1 && axis[1] - axis[0] < 1 ? exact : whole;

    function inspect(event) {
        const box = event.currentTarget.getBoundingClientRect();
        const px = (event.clientX - box.left) / box.width * width;
        setAt(points.reduce((best, point, index) => (Math.abs(x(point) - px) < Math.abs(x(points[best]) - px) ? index : best), 0));
    }
    function keys(event) {
        const from = at ?? points.length - 1;
        const next = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: points.length - 1, PageUp: from - 12, PageDown: from + 12 }[event.key];
        if (event.key === 'Escape') setAt(null);
        if (next === undefined) return;
        event.preventDefault();
        setAt(Math.max(0, Math.min(points.length - 1, next)));
    }
    return (
        <div className="ov-plot an-plot" ref={ref}>
            <svg viewBox={`0 0 ${width} ${height}`} tabIndex={0} role="img" onPointerMove={inspect} onPointerDown={inspect} onPointerLeave={event => event.pointerType === 'mouse' && setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}
                aria-label={hide ? 'Recorded account value. Amounts are hidden.' : `Account value from ${full.format(points[0].time)} to ${full.format(last.time)}. Lowest ${inr(low.value)}, highest ${inr(high.value)}, now ${inr(last.value)}. Use the arrow keys to read each record.`}>
                {axis.map(value => <g key={value}><line className="ov-grid" x1="8" x2={right} y1={y(value)} y2={y(value)} />{!hide && <text x={right + 8} y={y(value) + 4}>{label.format(value)}</text>}</g>)}
                {placePauses(breaks, middle).map(({ pause, ...at }) => <PauseMark key={pause.from} {...at} top={TOP} bottom={bottom} title={pauseText(pause, 'balances')} />)}
                {fall && <rect className="an-fall" x={x(fall.peak)} width={Math.max(2, x(fall.trough) - x(fall.peak))} y={TOP} height={bottom - TOP} />}
                {showCapital && <line className="ov-capital" x1="8" x2={right} y1={y(capital)} y2={y(capital)} />}
                <g className="ov-draw">
                    {points.length > 1 && <path className="an-area" d={under(lines.flat())} />}
                    {lines.slice(1).map((line, index) => <path key={line[0].time} className="ov-gap" d={path([lines[index].at(-1), line[0]])} />)}
                    {lines.map(line => (line.length > 1 ? (
                        <g key={line[0].time}><path className="an-area" d={under(line)} /><path className="ov-line" d={path(line)} /></g>
                    ) : <circle key={line[0].time} className="ov-point" cx={x(line[0])} cy={y(line[0].value)} r="3" />))}
                </g>
                {!hide && high.value > low.value && <g className="ov-extremes">
                    <circle cx={x(high)} cy={y(high.value)} r="3" /><text x={x(high)} y={y(high.value) - 9} textAnchor={anchor(high)}>High {whole.format(high.value)}</text>
                    <circle cx={x(low)} cy={y(low.value)} r="3" /><text x={x(low)} y={y(low.value) + 18} textAnchor={anchor(low)}>Low {whole.format(low.value)}</text>
                </g>}
                <circle className="ov-now" cx={x(last)} cy={y(last.value)} r="5" />
                {labels.map(item => <text key={item.x} x={8 + item.x} y={height - 6} textAnchor={item.x < 30 ? 'start' : item.x > right - 38 ? 'end' : 'middle'}>{item.text}</text>)}
                {active && <g className="ov-cross"><line x1={x(active)} x2={x(active)} y1={TOP} y2={bottom} /><circle className="ov-now" cx={x(active)} cy={y(active.value)} r="4.5" /></g>}
            </svg>
            {active && (
                <div className="ov-tip" role="status" data-below={y(active.value) < 130 || undefined}
                    style={{ left: `clamp(6.5em, ${x(active) / width * 100}%, calc(100% - 6.5em))`, top: `${y(active.value) / height * 100}%` }}>
                    <span>{active.live ? 'Now' : full.format(active.time)}</span>
                    {resumed && <small>First record after {lengthOf(resumed.to - resumed.from)}</small>}
                    <strong>{hide ? hidden : inr(active.value)}</strong>
                    <small className={tone(active.value - capital)}>{hide ? '' : `${signedMoney(active.value - capital)} `}({pct((active.value - capital) / capital * 100)})</small>
                    {!hide && active.cash != null && <small>{inr(active.cash)} cash, {inr(active.holdings)} in stocks</small>}
                </div>
            )}
        </div>
    );
}

export default function EquityChart({ history, portfolio, asOf, range, drawdown, hide, toolbar }) {
    const [mode, setMode] = useState('time');
    const points = useMemo(() => equityPoints(history, { time: Date.parse(asOf), value: Number(portfolio.netWorth), cash: portfolio.cashBalance, holdings: portfolio.holdingsValue }), [history, asOf, portfolio]);
    const recorded = points.filter(point => !point.live);
    const fall = useMemo(() => deepestFall(recorded), [points]); // eslint-disable-line react-hooks/exhaustive-deps
    const capital = startingCapital(portfolio);
    const first = recorded[0];
    const change = first ? Math.round((portfolio.netWorth - first.value) * 100) / 100 : null;
    const money = value => (hide ? hidden : inr(value));
    const days = { '1D': 1, '7D': 7, '30D': 30 }[range];
    const late = first && Date.parse(asOf) - first.time < days * DAY * .9;
    const { breaks } = useMemo(() => layoutEquity(points, 600, 'time'), [points]);
    const name = { '1D': 'past 24 hours', '7D': 'past 7 days', '30D': 'past 30 days' }[range];

    return (
        <section className="mk-card pg-card an-equity" aria-labelledby="an-equity">
            <header className="mk-panel-title">
                <div>
                    <h2 id="an-equity">Account value</h2>
                    <p className="an-now"><strong>{money(portfolio.netWorth)}</strong><b className={tone(portfolio.totalPnl)}>{hide ? '' : `${signedMoney(portfolio.totalPnl)} `}({pct(portfolio.totalPnl / capital * 100)})</b><span>since you started</span></p>
                </div>
                {toolbar}
            </header>
            {recorded.length > 1 ? (
                <>
                    <Plot key={`${range}:${mode}`} {...{ points, fall, capital, hide, mode }} />
                    <div className="an-key">
                        <ul>
                            <li data-key="capital">Starting cash {money(capital)}</li>
                            {fall && <li data-key="fall">Largest fall {(drawdown ?? fall.percent).toFixed(2)}%, {full.format(fall.peak.time)} to {full.format(fall.trough.time)}</li>}
                            {breaks.length > 0 && <li data-key="break">No records, {mode === 'time' ? 'shortened' : 'skipped'}</li>}
                        </ul>
                        <Segment label="Chart spacing" value={mode} onChange={setMode} options={[['time', 'By time'], ['records', 'Every record']]} />
                    </div>
                    <p className="mk-hint">
                        {mode === 'records' ? `All ${recorded.length.toLocaleString('en-IN')} recorded balances, evenly spaced. The distance between them does not show how much time passed.`
                            : breaks.length ? 'Balances are recorded only while the simulator runs. Gaps are shortened so the recorded periods stay readable.' : 'A balance is recorded about every five minutes while the simulator runs.'}
                        {late && ` The first record in this range is from ${full.format(first.time)}.`}
                    </p>
                </>
            ) : (
                <div className="ov-blank">
                    <h3>Not enough history for the {name}</h3>
                    <p>{recorded.length ? 'One balance has been recorded so far. ' : 'No balances have been recorded in this range. '}The chart starts once two are saved. That takes about ten minutes while the simulator runs.</p>
                </div>
            )}
            <dl className="pg-figures an-figures">
                <div><dt>Change in this range</dt><dd className={hide ? '' : tone(change)}>{change === null ? '—' : hide ? pct(change / first.value * 100) : <>{signedMoney(change)}<small>{pct(change / first.value * 100)}</small></>}</dd></div>
                <div><dt>Recorded high</dt><dd>{recorded.length ? money(Math.max(...recorded.map(point => point.value))) : '—'}</dd></div>
                <div><dt>Recorded low</dt><dd>{recorded.length ? money(Math.min(...recorded.map(point => point.value))) : '—'}</dd></div>
                <div><dt>Balances recorded</dt><dd>{recorded.length.toLocaleString('en-IN')}</dd></div>
            </dl>
        </section>
    );
}
