import { useId, useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import Explain from '../Explain.jsx';
import PauseMark, { pauseText } from '../PauseMark.jsx';
import { placePauses } from '../../utils/chartView.js';
import { balanceSeries, thin, ticks, valueDomain } from '../../utils/overview.js';
import { axisLabels, layoutEquity, lengthOf } from '../../utils/equity.js';
import { useTextWidth } from '../../hooks/useOverview.js';
import { hidden, inr, pct, signedMoney, tone } from '../../utils/format.js';

const ranges = [['1D', '1D', 'day'], ['7D', '1W', 'week'], ['30D', '1M', 'month']];
const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const moment = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** Height of the label under the lowest point, clear of the pause marks on the time axis. */
const LABEL = 32;
const DAY = 24 * 60 * 60 * 1000;

function Plot({ points, capital, hide, range }) {
    const [ref, width, unit] = useTextWidth(720);
    const [active, setActive] = useState(null);
    const id = useId();
    const height = width < 520 ? 230 : 320;
    const left = hide ? 6 : 72;
    const right = width - 14;
    const top = 26;
    const bottom = height - 34;
    const first = points[0].time;
    const span = points.at(-1).time - first;
    const { runs: recorded, place, breaks } = useMemo(() => layoutEquity(points, right - left, 'time'), [points, right, left]);
    const { min, max, showCapital } = valueDomain(points, capital, LABEL / (bottom - top));
    const x = point => left + place(point);
    const y = value => bottom - (value - min) / (max - min) * (bottom - top);
    const path = run => run.map((point, index) => `${index ? 'L' : 'M'}${x(point).toFixed(1)} ${y(point.value).toFixed(1)}`).join('');

    const under = run => `${path(run)}L${x(run.at(-1)).toFixed(1)} ${bottom}L${x(run[0]).toFixed(1)} ${bottom}Z`;
    const middle = pause => left + (pause.left + pause.right) / 2;
    const runs = useMemo(() => recorded.map(run => thin(run)), [recorded]);
    const high = points.reduce((a, b) => (b.value > a.value ? b : a));
    const low = points.reduce((a, b) => (b.value < a.value ? b : a));
    const last = points.at(-1);
    const at = active === null ? null : points[Math.min(active, points.length - 1)];
    const axis = ticks(min, max);
    const labels = axisLabels(thin(points, 400), place, right - left, (span > DAY * 1.5 ? day : clock).format);
    const edge = point => Math.min(right - 30, Math.max(left + 30, x(point)));
    const resumed = at && breaks.find(pause => pause.to === at.time);

    function inspect(event) {
        const box = event.currentTarget.getBoundingClientRect();
        const px = (event.clientX - box.left) / unit;
        let near = 0;
        let far = points.length - 1;
        while (far - near > 1) {
            const half = (near + far) >> 1;
            if (x(points[half]) < px) near = half;
            else far = half;
        }
        setActive(px - x(points[near]) < x(points[far]) - px ? near : far);
    }
    function step(event) {
        const size = Math.max(1, Math.round(points.length / 60));
        const move = { ArrowLeft: -size, ArrowRight: size, Home: -Infinity, End: Infinity }[event.key];
        if (event.key === 'Escape') setActive(null);
        if (!move) return;
        event.preventDefault();
        setActive(current => Math.max(0, Math.min(points.length - 1, (current ?? points.length - 1) + move)));
    }

    const summary = hide ? 'Recorded account value. Amounts are hidden.'
        : `Recorded account value. Now ${inr(last.value)}, highest ${inr(high.value)}, lowest ${inr(low.value)}.`;
    return (
        <div className="ov-plot" ref={ref}>
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${summary} Use the arrow keys to read each point.`} tabIndex={0}
                onPointerMove={inspect} onPointerDown={inspect} onKeyDown={step} onBlur={() => setActive(null)}
                onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null); }}>
                <defs>
                    <linearGradient id={id} x1="0" x2="0" y1={top} y2={bottom} gradientUnits="userSpaceOnUse">
                        <stop offset="0" stopColor="var(--accent)" stopOpacity=".2" />
                        <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
                    </linearGradient>
                </defs>
                {axis.map(value => (
                    <g key={value}>
                        <line className="ov-grid" x1={left} x2={right} y1={y(value)} y2={y(value)} />
                        {!hide && <text x={left - 10} y={y(value) + 4} textAnchor="end">{whole.format(value)}</text>}
                    </g>
                ))}
                {labels.map(item => (
                    <text key={item.x} x={left + item.x} y={height - 9}
                        textAnchor={item.x < 30 ? 'start' : item.x > right - left - 30 ? 'end' : 'middle'}>{item.text}</text>
                ))}
                {placePauses(breaks, middle).map(({ pause, ...at }) => <PauseMark key={pause.from} {...at} top={top} bottom={bottom} title={pauseText(pause, 'balances')} />)}
                {showCapital && <line className="ov-capital" x1={left} x2={right} y1={y(capital)} y2={y(capital)} />}
                <g className="ov-draw" key={range}>
                    <path className="mk-area" fill={`url(#${id})`} d={under(runs.flat())} />
                    {runs.map((run, index) => (
                        <g key={run[0].time}>
                            {index > 0 && <path className="ov-gap" d={path([runs[index - 1].at(-1), run[0]])} />}
                            {run.length > 1 && <path className="mk-area" fill={`url(#${id})`} d={under(run)} />}
                            {run.length > 1 ? <path className="ov-line" d={path(run)} />
                                : <circle className="ov-point" cx={x(run[0])} cy={y(run[0].value)} r="3" />}
                        </g>
                    ))}
                </g>
                {high.value > low.value && !at && (
                    <g className="ov-extremes">
                        <circle cx={x(high)} cy={y(high.value)} r="3" />
                        <text x={edge(high)} y={y(high.value) - 10} textAnchor="middle">Highest</text>
                        <circle cx={x(low)} cy={y(low.value)} r="3" />
                        <text x={edge(low)} y={y(low.value) + 19} textAnchor="middle">Lowest</text>
                    </g>
                )}
                {at && <line className="ov-cross" x1={x(at)} x2={x(at)} y1={top - 8} y2={bottom} />}
                <circle className="ov-now" cx={x(at ?? last)} cy={y((at ?? last).value)} r="4.5" />
            </svg>
            {at && (
                <div className="ov-tip" role="status" data-below={y(at.value) < 92 || undefined} style={{
                    left: `clamp(5.6em, ${x(at) / width * 100}%, calc(100% - 5.6em))`,
                    top: `${y(at.value) / height * 100}%`,
                }}>
                    <span>{moment.format(at.time)}</span>
                    {resumed && <small>First record after {lengthOf(resumed.to - resumed.from)}</small>}
                    <strong>{hide ? hidden : inr(at.value)}</strong>
                    {!hide && <small className={tone(at.value - capital)}>{signedMoney(at.value - capital)} since you started</small>}
                </div>
            )}
        </div>
    );
}

/** The account in one card: what it is worth, how that changed, and what it is made of. */
export default function BalanceChart({ balances, portfolio, capital, returnPercent, updatedAt, backendReady, hide, onToggle, range, onRange }) {
    const { history, error, retry } = balances;
    const points = useMemo(
        () => history && balanceSeries(history, { time: updatedAt, value: portfolio.netWorth }),
        [history, updatedAt, portfolio.netWorth]
    );
    const ready = points && points.length > 1;
    const change = ready ? points.at(-1).value - points[0].value : 0;
    const money = value => (hide ? hidden : inr(value));
    const gain = value => <span className={hide ? undefined : tone(value)}>{hide ? hidden : signedMoney(value)}</span>;
    const Icon = hide ? EyeOff : Eye;
    const figures = [
        ['Available cash', money(portfolio.availableCash), 'cash'],
        ['Held for orders', money(portfolio.reservedCash), 'reserved'],
        ['Shares you own', money(portfolio.holdingsValue)],
        ['Unrealized', gain(portfolio.unrealizedPnl), 'unrealized'],
        ['Realized', gain(portfolio.realizedPnl), 'realized'],
    ];

    return (
        <section className="ov-panel ov-performance" aria-labelledby="ov-performance">
            <header>
                <div className="ov-balance">
                    <h2 id="ov-performance">Account value
                        <button type="button" aria-pressed={hide} aria-label={hide ? 'Show balances' : 'Hide balances'} title={hide ? 'Show balances' : 'Hide balances'} onClick={onToggle}><Icon aria-hidden="true" /></button>
                    </h2>
                    <strong>{money(portfolio.netWorth)}</strong>
                    <p><b className={tone(portfolio.totalPnl)}>{hide ? '' : `${signedMoney(portfolio.totalPnl)} `}({pct(returnPercent)})</b> since you started with {hide ? hidden : inr(capital)}</p>
                </div>
                <div className="ov-period">
                    <div className="ov-segment" role="group" aria-label="Chart period">
                        {ranges.map(([value, label, name]) => (
                            <button type="button" key={value} aria-pressed={range === value} aria-label={`Past ${name}`} onClick={() => onRange(value)}>{label}</button>
                        ))}
                    </div>
                    {ready && <p><b className={tone(change)}>{hide ? pct(change / points[0].value * 100) : signedMoney(change)}</b> since {moment.format(points[0].time)}</p>}
                </div>
            </header>
            {ready ? <Plot points={points} capital={capital} hide={hide} range={range} />
                : points ? (
                    <div className="ov-blank">
                        <h3>No balances recorded yet</h3>
                        <p>TradeFlow records your account value every few minutes while the simulator runs. The first ones will appear here.</p>
                    </div>
                ) : error || !backendReady ? (
                    <div className="ov-blank">
                        <h3>The chart could not be loaded</h3>
                        <p>{error || 'It returns when TradeFlow reconnects.'}</p>
                        {backendReady && <button type="button" className="ov-button" onClick={retry}>Try again</button>}
                    </div>
                ) : <div className="ov-bone ov-bone-chart" role="status" aria-label="Loading recorded balances" />}
            <dl className="ov-figures">
                {figures.map(([label, value, term]) => <div key={label}><dt>{label}{term && <Explain term={term} />}</dt><dd>{value}</dd></div>)}
            </dl>
            {error && ready && <p className="ov-note">Showing the last loaded history. {error}</p>}
        </section>
    );
}
