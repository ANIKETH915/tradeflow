import { useMemo } from 'react';

import { useTextWidth } from '../../hooks/useOverview.js';
import { moment } from '../TerminalPlot.jsx';
import { inr, pct, signedMoney, tone } from '../../utils/format.js';
import { ticks } from '../../utils/overview.js';
import { STRATEGIES, tradesUntil } from '../../utils/replay.js';

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const TOP = 10;

function Curves({ study, strategy, index, capital }) {
    const [ref, width] = useTextWidth(520);
    const height = Math.round(Math.max(170, Math.min(270, width * .44)));
    const bottom = height - 26;
    const right = width - 76;
    const { prices, results } = study;
    const drawn = STRATEGIES.filter(({ key }) => results[key].progress);
    const last = prices.length - 1;
    const step = Math.max(1, Math.floor(prices.length / 500));
    const picked = useMemo(() => prices.map((_, position) => position).filter(position => position % step === 0), [prices, step]);
    const known = [...picked.filter(position => position < index), index];
    const values = drawn.flatMap(({ key }) => known.map(position => results[key].progress[position].value));
    const reach = Math.max(...values.map(value => Math.abs(value - capital)), capital * .002);
    const low = Math.min(capital - reach * .25, ...values) - reach * .08;
    const high = Math.max(capital + reach * .25, ...values) + reach * .08;
    const x = position => 4 + position / last * (right - 8);
    const y = value => bottom - (value - low) / (high - low) * (bottom - TOP);
    const axis = ticks(low, high, 6);
    const amount = axis.length > 1 && axis[1] - axis[0] < 1 ? inr : value => whole.format(value);
    return (
        <div className="ov-plot lab-curves" ref={ref}>
            <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Test account value for each strategy up to ${moment.format(prices[index].time)}. The figures are listed with the chart.`}>
                {axis.map(value => <g key={value}><line className="ov-grid" x1="4" x2={right} y1={y(value)} y2={y(value)} /><text x={right + 8} y={y(value) + 4}>{amount(value)}</text></g>)}
                <line className="ov-capital" x1="4" x2={right} y1={y(capital)} y2={y(capital)} />
                {[...drawn].sort((a, b) => (a.key === strategy) - (b.key === strategy)).map(({ key }) => (
                    <g key={key} data-strategy={key} data-dim={key !== strategy || undefined}>
                        <path className="lab-curve" d={known.map((position, at) => `${at ? 'L' : 'M'}${x(position).toFixed(1)} ${y(results[key].progress[position].value).toFixed(1)}`).join('')} />
                        <circle cx={x(index)} cy={y(results[key].progress[index].value)} r="4" />
                    </g>
                ))}
                <text x="4" y={height - 6}>{moment.format(prices[0].time)}</text>
                <text x={right} y={height - 6} textAnchor="end">{moment.format(prices[last].time)}</text>
            </svg>
        </div>
    );
}

export default function Comparison({ study, run, strategy, onStrategy, replay }) {
    const { index, ended } = replay;
    const capital = Number(run.config.capital);
    const rows = STRATEGIES.map(({ key, name }) => {
        const { data, error, events, progress } = study.results[key];
        if (!progress) return { key, name, note: error || `Not enough prices. This strategy needs ${{ BUY_HOLD: 2, SMA_CROSSOVER: 22, RSI: 16 }[key]}, and ${data?.samples ?? study.prices.length} ${data?.samples === 1 ? 'is' : 'are'} recorded.` };
        const trades = tradesUntil(events, index);
        // The full-period figures are the backtest's own. During replay they stop at the moment on screen.
        const value = ended ? Number(data.finalEquity) : progress[index].value;
        return { key, name, value, change: Math.round((value - capital) * 100) / 100, percent: ended ? data.returnPercent : (value - capital) / capital * 100, fall: ended ? data.risk.maxDrawdownPercent : progress[index].fall, trades };
    });
    const best = ended && run.fair ? rows.filter(row => row.value !== undefined).sort((a, b) => b.value - a.value) : [];
    const leader = best.length > 1 && best[0].value > best[1].value ? best[0].key : null;
    return (
        <section className="mk-card pg-card lab-compare" aria-labelledby="lab-compare">
            <header className="mk-panel-title"><h2 id="lab-compare">Strategy comparison</h2><span className="mk-hint">{ended ? 'Whole period' : `Up to ${moment.format(study.prices[index].time)}`}</span></header>
            <div>
                {rows.some(row => row.value !== undefined) && <Curves {...{ study, strategy, index, capital }} />}
                <ul>
                    {rows.map(row => (
                        <li key={row.key} data-strategy={row.key}>
                            <button type="button" aria-pressed={strategy === row.key} onClick={() => onStrategy(row.key)}>
                                <span>{row.name}{leader === row.key && <em>Highest value</em>}</span>
                                {row.note ? <small>{row.note}</small> : (
                                    <>
                                        <strong>{inr(row.value)}</strong>
                                        <b className={tone(row.change)}>{signedMoney(row.change)} ({pct(row.percent)})</b>
                                        <small>{row.trades.orders ? `${row.trades.buys} ${row.trades.buys === 1 ? 'buy' : 'buys'}, ${row.trades.sells} ${row.trades.sells === 1 ? 'sale' : 'sales'}` : 'No trades'}</small>
                                        <small>Largest fall {row.fall == null ? '—' : `${row.fall.toFixed(2)}%`}</small>
                                        {row.trades.sells > 0 && <small>{row.trades.wins} of {row.trades.sells} sold at a profit</small>}
                                    </>
                                )}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
            <p className="mk-hint">Each strategy starts with {inr(capital)} and buys whole shares. No fees are included. Past simulated results do not predict future ones.{!run.fair && ' One test ended a price later than the others, so the results are not exactly comparable.'}</p>
        </section>
    );
}
