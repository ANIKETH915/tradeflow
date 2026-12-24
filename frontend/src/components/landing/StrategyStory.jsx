import { useMemo, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { replay, resultAt } from './indicators.js';
import { START_CASH, percent, rupees, samplePath, toneOf } from './sampleMarket.js';
import { line, scale, useWidth } from './parts.jsx';

const LENGTH = 7 * 48;
const strategies = [
    ['HOLD', 'Buy and Hold', 'Buys at the start and holds until the end. Use it as a baseline for the other two.'],
    ['AVERAGE', 'Moving Average Crossover', 'Buys when the 5-price average moves above the 20-price average, and sells when it falls back below.'],
    ['RSI', 'RSI Strategy', 'Buys when RSI drops to 30 and sells when it rises to 70.'],
];

export default function StrategyStory() {
    const [seed, setSeed] = useState(9);
    const [chosen, setChosen] = useState('AVERAGE');
    const [at, setAt] = useState(LENGTH - 1);
    const [box, width] = useWidth(760);
    const runs = useMemo(() => {
        const prices = samplePath(17_850, LENGTH, 42, seed);
        return strategies.map(([id, name, rule]) => ({ id, name, rule, ...replay(prices, id, START_CASH) }));
    }, [seed]);
    const run = runs.find(item => item.id === chosen);
    const result = resultAt(run, at, START_CASH);
    const height = Math.round(Math.max(220, Math.min(520, width * .42)));
    const right = width < 520 ? width : width - 80;
    const y = scale(runs.flatMap(item => item.equity), 10, height - 8, .05);
    const x = i => i / (LENGTH - 1) * (right - 6) + 1;
    const day = Math.min(7, Math.floor(at / 48) + 1);

    return (
        <div className="lp-card lp-strategy">
            <div className="lp-strategy-pick" role="group" aria-label="Highlight a strategy">
                {runs.map(({ id, name }) => (
                    <button type="button" key={id} data-run={id} aria-pressed={chosen === id} onClick={() => setChosen(id)}><i aria-hidden="true" />{name}</button>
                ))}
            </div>
            <div ref={box}>
                <svg className="lp-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Sample account value for three strategies over seven days. ${run.name}: ${rupees(result.value)} on day ${day}.`}>
                    <defs>
                        <clipPath id="lp-past"><rect width={x(at) + 1} height={height} /></clipPath>
                        <linearGradient id="lp-run-fill" data-run={chosen} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor="var(--run)" stopOpacity=".2" /><stop offset="1" stopColor="var(--run)" stopOpacity="0" />
                        </linearGradient>
                    </defs>
                    {y.ticks(4).map(value => (
                        <g key={value} className="lp-grid">
                            <line x1="0" x2={right} y1={y(value)} y2={y(value)} />
                            {right < width && <text x={width} y={y(value) + 4} textAnchor="end">{rupees(value)}</text>}
                        </g>
                    ))}
                    <line className="lp-baseline" x1="0" x2={right} y1={y(START_CASH)} y2={y(START_CASH)} />
                    {[false, true].map(past => (
                        <g key={String(past)} clipPath={past ? 'url(#lp-past)' : undefined} opacity={past ? 1 : .2}>
                            {[...runs].sort((a, b) => (a.id === chosen) - (b.id === chosen)).map(item => {
                                const path = line(item.equity.map((value, i) => [x(i), y(value)]));
                                return (
                                    <g key={item.id} data-run={item.id} data-chosen={item.id === chosen}>
                                        {past && item.id === chosen && <path d={`${path}L${x(LENGTH - 1)} ${height}L1 ${height}Z`} fill="url(#lp-run-fill)" />}
                                        <path className="lp-run" d={path} />
                                    </g>
                                );
                            })}
                        </g>
                    ))}
                    {at < LENGTH - 1 && <line className="lp-cursor" x1={x(at)} x2={x(at)} y1="0" y2={height} />}
                    <g data-run={chosen}><circle className="lp-run-dot" cx={x(at)} cy={y(result.value)} r="5" /></g>
                </svg>
            </div>
            <div className="lp-replay" style={{ width: right / width * 100 + '%' }}>
                <input type="range" min="0" max={LENGTH - 1} value={at} aria-label="Move through the sample week" style={{ '--at': at / (LENGTH - 1) }}
                    aria-valuetext={`Day ${day} of 7`} onChange={event => setAt(Number(event.target.value))} />
                <p><span>Day 1</span><b>{at === LENGTH - 1 ? 'Full week' : `Day ${day} of 7`}</b><span>Day 7</span></p>
            </div>
            <dl>
                <div><dt>Account value</dt><dd>{rupees(result.value)}</dd></div>
                <div><dt>Return</dt><dd data-tone={toneOf(result.gain)}>{percent(result.gain, 1)}</dd></div>
                <div><dt>Largest drop</dt><dd data-tone={result.drawdown >= .05 ? 'down' : undefined}>{percent(-result.drawdown, 1)}</dd></div>
                <div><dt>Profitable sales</dt><dd>{result.sales ? `${result.winRate.toFixed(0)}% of ${result.sales}` : 'None yet'}</dd></div>
            </dl>
            <div className="lp-strategy-foot">
                <p aria-live="polite"><b>{run.name}.</b> {run.rule}</p>
                <button type="button" className="lp-text-button" onClick={() => { setSeed(old => old % 900 + 1); setAt(LENGTH - 1); }}>
                    <Shuffle size="1rem" aria-hidden="true" /> Use different prices
                </button>
            </div>
        </div>
    );
}
