import { useMemo, useState } from 'react';
import { Activity, ArrowLeftRight, Bell, Calculator, ChartCandlestick, ClipboardList, Goal, TrendingUp } from 'lucide-react';
import { ema, rsi, sma } from './indicators.js';
import { samplePlans } from './samplePlans.js';
import { START_CASH, candles, rupees, rupeesExact, samplePath } from './sampleMarket.js';
import { line, scale, useWidth } from './parts.jsx';

const allBars = candles(samplePath(17_850, 96 * 6, 30, 143), 6);

const tagWidth = text => text.length * 6.7 + 20;

/** A small label that stays inside the chart. */
function Tag({ x, y, width, tone, children }) {
    const text = [children].flat().join('');
    const w = tagWidth(text);
    const left = Math.max(2, Math.min(width - w - 2, x - w / 2));
    return (
        <g className="lp-tag" data-tone={tone}>
            <rect x={left} y={y - 13} width={w} height="26" rx="6" />
            <text x={left + w / 2} y={y + 4}>{text}</text>
        </g>
    );
}

function Candles({ bars, x, y, gap }) {
    return bars.map((bar, i) => (
        <g key={i} className="lp-candle" data-up={bar.close >= bar.open}>
            <line x1={x(i)} x2={x(i)} y1={y(bar.high)} y2={y(bar.low)} />
            <rect x={x(i) - gap * .32} width={gap * .64} y={y(Math.max(bar.open, bar.close))}
                height={Math.max(1.5, Math.abs(y(bar.open) - y(bar.close)))} rx="1" />
        </g>
    ));
}

/** The clearest candle to label: a large body with nothing behind its two labels. */
function pickCandle({ bars, x, y, gap, width }, taken) {
    let best = null;
    for (const [i, bar] of bars.entries()) {
        for (const closeSide of [-1, 1]) {
            for (const openSide of [-1, 1]) {
                const tags = [[bar.close, closeSide], [bar.open, openSide]].map(([value, side]) => ({ x: x(i) + side * (gap * .5 + 45), y: y(value), side }));
                if (Math.abs(tags[0].y - tags[1].y) < 28 && closeSide === openSide) continue;
                if (tags.some(tag => tag.x < 32 || tag.x > width - 32)) continue;
                const hidden = tags.reduce((sum, tag) => sum
                    + bars.filter((other, n) => Math.abs(x(n) - tag.x) < 30 + gap / 2 && y(other.low) > tag.y - 15 && y(other.high) < tag.y + 15).length
                    + 9 * taken.filter(other => Math.abs(other.x - tag.x) < 90 && Math.abs(other.y - tag.y) < 30).length, 0);
                const score = Math.min(60, Math.abs(tags[0].y - tags[1].y)) - hidden * 40;
                if (!best || score > best.score) best = { score, i, tags };
            }
        }
    }
    return best;
}

function CandleLayer({ bars, x, y, gap, width }) {
    const high = bars.reduce((best, item, i) => (item.high > bars[best].high ? i : best), 0);
    const low = bars.reduce((best, item, i) => (item.low < bars[best].low ? i : best), 0);
    const ends = [{ x: x(high), y: y(bars[high].high) - 22 }, { x: x(low), y: y(bars[low].low) + 22 }];
    const { i, tags } = pickCandle({ bars, x, y, gap, width }, ends);
    return (
        <>
            <Candles {...{ bars, x, y, gap }} />
            <path className="lp-pointer" d={tags.map(tag => `M${x(i) + tag.side * gap * .5} ${tag.y}h${tag.side * 20}`).join('')} />
            <Tag {...tags[0]} width={width}>Close</Tag>
            <Tag {...tags[1]} width={width}>Open</Tag>
            <Tag {...ends[0]} width={width} tone="up">Highest price</Tag>
            <Tag {...ends[1]} width={width} tone="down">Lowest price</Tag>
        </>
    );
}

function IndicatorLayer({ bars, all, x, y, gap, width, height, plot }) {
    const closes = all.map(bar => bar.close);
    const from = all.length - bars.length;
    const draw = (values, to) => line(values.slice(from).flatMap((value, i) => (value === null ? [] : [[x(i), to(value)]])));
    const strength = value => height - 26 - value / 100 * (height - 26 - plot - 26);
    return (
        <>
            <Candles {...{ bars, x, y, gap }} />
            <path className="lp-line" data-line="blue" d={draw(sma(closes, 20), y)} />
            <path className="lp-line" data-line="green" d={draw(ema(closes, 20), y)} />
            <rect className="lp-rsi" x="0" width={width} y={strength(70)} height={strength(30) - strength(70)} />
            <line className="lp-dash" x1="0" x2={width} y1={strength(70)} y2={strength(70)} />
            <line className="lp-dash" x1="0" x2={width} y1={strength(30)} y2={strength(30)} />
            <path className="lp-line" data-line="blue" d={draw(rsi(closes), strength)} />
            <text className="lp-axis" x="2" y={strength(70) - 7}>RSI 14, with guides at 70 and 30</text>
        </>
    );
}

const last = samplePlans.alert.prices.length - 1;
const PriceLine = ({ prices, x, y }) => <path className="lp-line" data-line="blue" d={line(prices.map((value, i) => [x(i), y(value)]))} />;
const Ring = ({ prices, at, x, y, tone }) => <circle className="lp-ring" data-tone={tone} cx={x(at)} cy={y(prices[at])} r="7" />;

function AlertLayer({ prices, target, hit, x, y, width }) {
    return (
        <>
            <line className="lp-level" x1="0" x2={width} y1={y(target)} y2={y(target)} />
            <PriceLine {...{ prices, x, y }} />
            <Ring {...{ prices, at: hit, x, y }} />
            <Tag x={0} y={y(target) - 21} width={width}>Alert me at {rupees(target)}</Tag>
            <Tag x={x(hit)} y={y(prices[hit]) - 27} width={width} tone="up">Price reached</Tag>
        </>
    );
}

function OrderLayer({ prices, limit, hit, x, y, width }) {
    return (
        <>
            <line className="lp-level" data-tone="up" x1="0" x2={width} y1={y(limit)} y2={y(limit)} />
            <PriceLine {...{ prices, x, y }} />
            <Ring {...{ prices, at: 0, x, y }} />
            <Ring {...{ prices, at: hit, x, y, tone: 'up' }} />
            <Tag x={0} y={y(prices[0]) - 27} width={width}>Market buy at {rupees(prices[0])}</Tag>
            <Tag x={x(hit)} y={y(limit) + 34} width={width} tone="up">Limit buy fills at {rupees(limit)} or less</Tag>
        </>
    );
}

function ExitLayer({ prices, target, stop, hit, x, y, width }) {
    return (
        <>
            <rect className="lp-zone" data-tone="up" width={width} y={y(target)} height={y(prices[0]) - y(target)} />
            <rect className="lp-zone" data-tone="down" width={width} y={y(prices[0])} height={y(stop) - y(prices[0])} />
            <PriceLine {...{ prices, x, y }} />
            <Ring {...{ prices, at: 0, x, y }} />
            <Ring {...{ prices, at: hit, x, y, tone: 'up' }} />
            <Tag x={0} y={y(target) - 21} width={width} tone="up">Take-profit at {rupees(target)}</Tag>
            <Tag x={0} y={y(stop) + 21} width={width} tone="down">Stop at {rupees(stop)}</Tag>
        </>
    );
}

function TrailLayer({ prices, stops, hit, x, y, width }) {
    const steps = stops.map((value, i) => (i ? `H${x(i)}V${y(value)}` : `M${x(0)} ${y(value)}`)).join('');
    return (
        <>
            <PriceLine {...{ prices, x, y }} />
            <path className="lp-line" data-line="red" d={steps} />
            <Ring {...{ prices, at: 0, x, y }} />
            <Ring {...{ prices, at: hit, x, y, tone: 'down' }} />
            <Tag x={x(34)} y={y(stops[26]) + 34} width={width} tone="down">Stop follows 2% below</Tag>
            <Tag x={x(hit)} y={y(prices[hit]) + 30} width={width}>Sells here</Tag>
        </>
    );
}

function ToolChart({ layer: Layer, plan, lower, label }) {
    const [box, width] = useWidth(780);
    const height = Math.round(Math.max(330, Math.min(600, width * .52)));
    const count = width < 420 ? 34 : width < 620 ? 44 : 56;
    const bars = allBars.slice(-count);
    const plot = lower ? height - 140 : height - 14;
    const right = width < 520 ? width : width - 66;
    const values = plan
        ? [...plan.prices, ...['target', 'stop', 'limit'].flatMap(key => plan[key] ?? []), ...plan.stops ?? []]
        : bars.flatMap(bar => [bar.high, bar.low]);
    const y = scale(values, plan ? 50 : 34, plot - (plan ? 46 : 30), .04);
    const gap = right / count;
    const x = plan ? i => 9 + i / last * (right - 18) : i => (i + .5) * gap;
    return (
        <div ref={box}>
            <svg className="lp-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
                {y.ticks(5).map(value => (
                    <g key={value} className="lp-grid">
                        <line x1="0" x2={right} y1={y(value)} y2={y(value)} />
                        {right < width && <text x={width} y={y(value) + 4} textAnchor="end">{rupees(value)}</text>}
                    </g>
                ))}
                {[.125, .375, .625, .875].map(part => <line key={part} className="lp-grid-line" x1={right * part} x2={right * part} y1="0" y2={height} />)}
                <g className="lp-draw"><Layer {...{ ...plan, bars, all: allBars, x, y, gap, width: right, height, plot }} /></g>
            </svg>
        </div>
    );
}

const estimate = { shares: 2, price: 17_850 };

function Estimate() {
    const cost = estimate.shares * estimate.price;
    const rows = [
        ['Estimated cost', rupeesExact(cost)],
        ['Available cash after', rupeesExact(START_CASH - cost)],
        ['Average cost', rupeesExact(estimate.price)],
        ['Break-even price', rupeesExact(estimate.price)],
        ['Most you can order', `${Math.floor(START_CASH / estimate.price)} shares`],
        ['Share of account after', (cost / START_CASH * 100).toFixed(2) + '%'],
    ];
    return (
        <div className="lp-sheet">
            <p><b>Buy {estimate.shares} Apple shares</b><span>Market order at {rupeesExact(estimate.price)}</span></p>
            <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        </div>
    );
}

const waiting = [
    ['Limit buy', '1 Amazon', '₹16,500', 'Until cancelled', '₹16,500 cash held'],
    ['Stop-limit sell', '1 Google', 'Stop ₹13,900, limit ₹13,850', 'Until a date you pick', '1 share held'],
    ['Trailing stop sell', '1 Apple', '2% below the high', 'Today only', '1 share held'],
];

function Waiting() {
    return (
        <div className="lp-sheet">
            <p><b>Waiting orders</b><span>Example</span></p>
            <ul>
                {waiting.map(([type, what, rule, until, held]) => (
                    <li key={type}><span><b>{type}</b> {what}</span><span>{rule}</span><small>{until}</small><small>{held}</small></li>
                ))}
            </ul>
        </div>
    );
}

const { prices: [entry], target, stop } = samplePlans.exit;
const tools = [
    ['candles', 'Candlestick charts', ChartCandlestick, 'Each candle covers a fixed period. The thick part runs between the opening and closing prices, and the thin line reaches the highest and lowest. Green means the price rose, red means it fell.', { layer: CandleLayer }],
    ['indicators', 'Technical indicators', Activity, 'SMA and EMA are average prices. SMA counts every price equally, while EMA gives recent prices more weight. RSI compares recent gains with recent losses on a scale of 0 to 100.', { layer: IndicatorLayer, lower: true }],
    ['alerts', 'Watchlists and price alerts', Bell, 'Keep a list of stocks and set a target price for any of them. You get an alert when the price is reached. Alerts don’t place orders.', { layer: AlertLayer, plan: samplePlans.alert }],
    ['orders', 'Market and limit orders', ArrowLeftRight, 'A market order trades straight away at the price you reviewed. A limit order waits for the price you set, so you never pay more than your limit when buying or accept less when selling.', { layer: OrderLayer, plan: samplePlans.limit }],
    ['exits', 'Stop-loss and take-profit', Goal, `Set one price to take a profit and another to limit a loss. When one order fills, the other is cancelled. Here, the possible gain is ${rupees(target - entry)} a share and the possible loss is about ${rupees(entry - stop)}. A stop can sell slightly below its price.`, { layer: ExitLayer, plan: samplePlans.exit }],
    ['trailing', 'Trailing stop-loss', TrendingUp, 'The stop moves up as the price rises and stays where it is when the price falls. If the price drops to the stop, your shares are sold at the next simulated price.', { layer: TrailLayer, plan: samplePlans.trail }],
    ['preview', 'Pre-trade estimates', Calculator, 'Check the cost, remaining cash and break-even price before you place an order. If it can’t be placed, the reason is shown.', { panel: Estimate }],
    ['waiting', 'Order management', ClipboardList, 'You can change or cancel an order while it waits, or let it expire. The cash or shares it needs stay reserved until then.', { panel: Waiting }],
];

export default function ToolExplorer() {
    const [chosen, setChosen] = useState('candles');
    const [id, name, , text, view] = useMemo(() => tools.find(tool => tool[0] === chosen), [chosen]);
    const Panel = view.panel;
    return (
        <>
            <div className="lp-tool-list" role="group" aria-label="Choose a trading tool">
                {tools.map(([key, label, Icon]) => (
                    <button type="button" key={key} aria-pressed={key === chosen} onClick={() => setChosen(key)}>
                        <Icon size="1.125rem" aria-hidden="true" />{label}
                    </button>
                ))}
            </div>
            <div className="lp-card lp-tool-view">
                <div className="lp-tool-stage" key={id}>{Panel ? <Panel /> : <ToolChart {...view} label={`${name}, shown on sample prices`} />}</div>
                <div className="lp-tool-text" aria-live="polite">
                    <h3>{name}</h3>
                    <p>{text}</p>
                    {id === 'indicators' && <ul className="lp-legend"><li data-line="blue">SMA 20</li><li data-line="green">EMA 20</li></ul>}
                </div>
            </div>
        </>
    );
}
