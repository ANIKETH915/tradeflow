import { useMemo, useRef, useState } from 'react';

import { moment, useArea } from '../TerminalPlot.jsx';
import PauseMark, { pauseText } from '../PauseMark.jsx';
import { placePauses } from '../../utils/chartView.js';
import { describeEvent } from './words.js';
import { inr } from '../../utils/format.js';
import { ticks } from '../../utils/overview.js';
import { lengthOf } from '../../utils/equity.js';
import { candleLength, candlesOf, candlesUntil, frameOf, spacingOf } from '../../utils/replay.js';

const AXIS = 28;
const RSI = 80;
const RSI_GAP = 20;
const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const NONE = new Set();
const lengths = { 900: '15 min', 1800: '30 min', 3600: '1 hour', 7200: '2 hour', 14400: '4 hour', 28800: '8 hour', 86400: '1 day' };

/** Joins values into a line. Empty positions and any given breaks are left open. */
function linePath(values, from, to, step, x, y, breaks = NONE) {
    let path = '';
    let open = false;
    for (let index = from; index <= to; index += 1) {
        const value = values[index];
        if (breaks.has(index)) open = false;
        if (value == null) { open = false; continue; }
        if (open && index % step && index !== to && !breaks.has(index + 1)) continue;
        // A price on its own would have no length, and so could not be seen.
        const alone = !open && (index === to || breaks.has(index + 1));
        path += `${open ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}${alone ? 'h.01' : ''}`;
        open = true;
    }
    return path;
}

/** Recorded prices up to the replay position. Later prices are neither drawn nor used for the scale. */
export default function ReplayChart({ study, strategy, index, close, kind, focus, name }) {
    const [ref, area] = useArea();
    const [at, setAt] = useState(null);
    const svg = useRef(null);
    const { prices, indicators, pauses } = study;
    const { events, holdings } = study.results[strategy];
    const total = prices.length;
    const [from, to] = frameOf(total, index, close);
    const shown = Math.min(index, to);
    const left = 6;
    // Room for the notes that explain each event.
    const TOP = events.length ? 84 : 14;
    const right = area.width - 84;
    const end = area.height - AXIS;
    const showRsi = strategy === 'RSI';
    const rsiTop = end - RSI;
    const bottom = showRsi ? rsiTop - RSI_GAP : end;
    const step = (right - left) / (to - from + 1);
    const x = position => left + (position - from + .5) * step;

    const spacing = useMemo(() => spacingOf(prices), [prices]);
    const seconds = candleLength(to - from + 1, right - left, spacing);
    const all = useMemo(() => candlesOf(prices, seconds), [prices, seconds]);
    const candles = useMemo(() => candlesUntil(all, prices, index).filter(candle => candle.last >= from), [all, prices, index, from]);
    const lines = strategy === 'SMA_CROSSOVER' ? [['fast', indicators.fast], ['slow', indicators.slow]] : [];

    const [low, high] = useMemo(() => {
        let min = Infinity;
        let max = -Infinity;
        const include = value => { if (value != null) { min = Math.min(min, value); max = Math.max(max, value); } };
        for (let position = from; position <= shown; position += 1) {
            include(prices[position].price);
            if (strategy === 'SMA_CROSSOVER') include(indicators.slow[position]);
        }
        const room = Math.max((max - min) * .12, max * .0012);
        return [min - room, max + room];
    }, [prices, indicators, strategy, from, shown]);
    const y = value => bottom - (value - low) / (high - low) * (bottom - TOP);
    const rsiY = value => end - value / 100 * RSI;

    const breaks = useMemo(() => new Set(pauses.map(pause => pause.index)), [pauses]);
    const stride = Math.max(1, Math.floor(1.2 / step));
    // Indicators run from one recorded price to the next, so only the price line opens at a pause.
    const path = (values, scale = y, open) => linePath(values, from, shown, stride, x, scale, open);
    const paused = pauses.filter(pause => pause.index > from && pause.index <= shown);
    const pauseX = pause => x(pause.index - .5);
    const bridges = paused.map(({ index: next }) => `M${x(next - 1).toFixed(1)} ${y(prices[next - 1].price).toFixed(1)}L${x(next).toFixed(1)} ${y(prices[next].price).toFixed(1)}`).join('');
    const priceValues = useMemo(() => prices.map(point => point.price), [prices]);

    const seen = events.filter(event => event.index >= from && event.index <= shown);
    const fills = seen.filter(event => event.kind === 'fill');
    // Many trades side by side would hide each other, so the signals wait for the close-up.
    const dense = fills.length > (right - left) / 22;
    // A week can hold hundreds of trades. One shape for each side keeps replay smooth.
    const arrows = { BUY: '', SELL: '' };
    for (const { side, index: position, price } of fills) {
        const size = dense ? 4 : 6.5;
        const way = side === 'BUY' ? 1 : -1;
        arrows[side] += `M${x(position).toFixed(1)} ${(y(Number(price)) + way * 7).toFixed(1)}l${size} ${way * size * 1.5}h${-2 * size}Z`;
    }
    const held = holdings.filter(period => period.from <= shown && period.to >= from).map(period => {
        const width = Math.max(2, x(Math.min(period.to, shown)) - x(period.from));
        return `M${x(period.from).toFixed(1)} ${TOP}h${width.toFixed(1)}V${bottom}h${(-width).toFixed(1)}Z`;
    }).join('');
    const bodies = { up: ['', ''], down: ['', ''] };
    if (kind === 'candles') {
        for (const candle of candles) {
            const side = candle.close >= candle.open ? 'up' : 'down';
            const middle = x((candle.first + candle.last) / 2);
            const width = Math.max(1, Math.min(18, (candle.last - candle.first + 1) * step * .66));
            bodies[side][0] += `M${middle.toFixed(1)} ${y(candle.high).toFixed(1)}V${y(candle.low).toFixed(1)}`;
            bodies[side][1] += `M${(middle - width / 2).toFixed(1)} ${Math.min(y(candle.open), y(candle.close)).toFixed(1)}h${width.toFixed(1)}v${Math.max(1.4, Math.abs(y(candle.open) - y(candle.close))).toFixed(1)}h${(-width).toFixed(1)}Z`;
        }
    }

    const axis = ticks(low, high, Math.max(3, Math.min(7, Math.round((bottom - TOP) / 58))));
    const amount = axis.length > 1 && axis[1] - axis[0] < 1 ? inr : value => whole.format(value);
    const marks = useMemo(() => {
        const count = Math.max(2, Math.floor((right - left) / 92));
        const long = prices[to].time - prices[from].time > 2 * 86400000;
        const list = [];
        for (let mark = 0; mark < count; mark += 1) {
            const position = Math.round(from + (mark + .5) / count * (to - from));
            const text = (long ? day : clock).format(prices[position].time);
            const before = list.at(-1);
            const turned = !long && before && day.format(prices[position].time) !== day.format(prices[before.position].time);
            if (before?.text !== text) list.push({ position, text: turned ? day.format(prices[position].time) : text, strong: turned });
        }
        return list;
    }, [prices, from, to, right]);

    const active = at !== null && at >= from && at <= shown ? at : null;
    const resumed = pauses.find(pause => pause.index === active);
    const read = active ?? shown;
    const candle = kind === 'candles' ? candles.find(item => item.first <= read && item.last >= read) : null;
    const latest = prices[shown].price;
    const rising = shown === from || latest >= prices[Math.max(from, candles.at(-1)?.first ?? shown)].price;
    const note = active === null && focus && focus.index >= from && focus.index <= shown ? describeEvent(focus, strategy) : null;
    const noteX = note ? x(focus.index) : 0;

    function inspect(event) {
        const box = svg.current.getBoundingClientRect();
        const wanted = Math.round((event.clientX - box.left) / area.unit / step - left / step - .5) + from;
        setAt(Math.max(from, Math.min(shown, wanted)));
    }
    function keys(event) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const size = Math.max(1, Math.round((to - from) / 12));
        const next = { ArrowLeft: read - 1, ArrowRight: read + 1, PageUp: read - size, PageDown: read + size, Home: from, End: shown }[event.key];
        if (event.key === 'Escape' && active !== null) { event.stopPropagation(); setAt(null); }
        if (next === undefined) return;
        event.preventDefault();
        setAt(Math.max(from, Math.min(shown, next)));
    }
    const value = study.results[strategy].progress?.[read]?.value;

    return (
        <>
            <p className="mk-readout lab-readout">
                {kind === 'candles' && <span>{lengths[seconds]} candles</span>}
                {strategy === 'SMA_CROSSOVER' && <>
                    <span className="mk-key" data-line="fast">SMA 5 {indicators.fast[read] === null ? 'needs 5 prices' : <b>{inr(indicators.fast[read])}</b>}</span>
                    <span className="mk-key" data-line="slow">SMA 20 {indicators.slow[read] === null ? 'needs 20 prices' : <b>{inr(indicators.slow[read])}</b>}</span>
                </>}
                {showRsi && <span className="mk-key" data-line="rsi">RSI 14 {indicators.rsi[read] === null ? 'needs 15 prices' : <b>{indicators.rsi[read].toFixed(1)}</b>}</span>}
                {holdings.length > 0 && <span className="mk-key" data-line="held">Holding shares</span>}
                {events.length > 0 && <><span className="mk-key" data-line="signal">{dense ? 'Signals show in Close-up' : 'Signal'}</span><span className="mk-key" data-line="fill">Order filled</span></>}
            </p>
            <div className="mk-plot lab-plot" ref={ref}>
                <svg ref={svg} viewBox={`0 0 ${area.width} ${area.height}`} tabIndex={0} role="img"
                    aria-label={`${name} recorded simulated prices up to ${moment.format(prices[shown].time)}. Price ${inr(latest)}. Use the arrow keys to read each price.`}
                    onPointerDown={inspect} onPointerMove={inspect} onPointerLeave={event => event.pointerType === 'mouse' && setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
                    <defs><clipPath id="lab-clip"><rect x={left} y="0" width={right - left} height={area.height} /></clipPath></defs>
                    {axis.map(line => <g key={line}><line className="mk-grid" x1={left} x2={right} y1={y(line)} y2={y(line)} />{Math.abs(y(line) - y(latest)) > 16 && <text x={right + 9} y={y(line) + 4}>{amount(line)}</text>}</g>)}
                    {marks.map(({ position, text, strong }) => <g key={position}><line className="mk-grid" x1={x(position)} x2={x(position)} y1={TOP} y2={end} /><text x={x(position)} y={area.height - 8} textAnchor="middle" className={strong ? 'mk-day' : undefined}>{text}</text></g>)}
                    <g clipPath="url(#lab-clip)">
                        {held && <path className="lab-held" d={held} />}
                        {placePauses(paused, pauseX).map(({ pause, ...at }) => <PauseMark key={pause.index} {...at} top={TOP} bottom={bottom} title={pauseText(pause)} />)}
                        {kind === 'candles' ? Object.entries(bodies).map(([side, [wicks, body]]) => <g key={side} className={`mk-${side}`}><path className="mk-wick" d={wicks} /><path className="mk-body" d={body} /></g>)
                            : <><path className="mk-bridge" d={bridges} /><path className="mk-close" d={path(priceValues, y, breaks)} /></>}
                        {lines.map(([key, values]) => <path key={key} className="mk-line" data-line={key} d={path(values)} />)}
                        {showRsi && (
                            <g className="mk-rsi">
                                <line className="mk-divide" x1={left} x2={right} y1={rsiTop - RSI_GAP / 2} y2={rsiTop - RSI_GAP / 2} />
                                <rect x={left} width={right - left} y={rsiY(70)} height={rsiY(30) - rsiY(70)} />
                                {[70, 30].map(limit => <line key={limit} x1={left} x2={right} y1={rsiY(limit)} y2={rsiY(limit)} />)}
                                <path className="mk-line" data-line="rsi" d={path(indicators.rsi, rsiY)} />
                            </g>
                        )}
                        {!dense && seen.filter(event => event.kind === 'signal').map(event => <circle key={`s${event.index}`} className="lab-signal" data-side={event.side} cx={x(event.index)} cy={y(event.price)} r="4.5" />)}
                        {['BUY', 'SELL'].map(side => <path key={side} className="lab-fill" data-side={side} d={arrows[side]} />)}
                        {index < study.prices.length - 1 && <line className="lab-head" x1={x(shown)} x2={x(shown)} y1={TOP} y2={end} />}
                        {active !== null && <g className="mk-cross"><line x1={x(active)} x2={x(active)} y1={TOP} y2={end} /><line x1={left} x2={right} y1={y(prices[active].price)} y2={y(prices[active].price)} /><circle cx={x(active)} cy={y(prices[active].price)} r="4" /></g>}
                        {note && <g className="lab-focus" data-side={focus.side}><line x1={noteX} x2={noteX} y1={TOP} y2={y(Number(focus.price))} /><circle cx={noteX} cy={y(Number(focus.price))} r="9" /></g>}
                    </g>
                    {showRsi && [70, 30].map(limit => <text key={limit} x={right + 9} y={rsiY(limit) + 4}>{limit}</text>)}
                    <g className={`mk-tag mk-price ${rising ? 'mk-up' : 'mk-down'}`}><rect x={right + 4} y={y(latest) - 10} width={inr(latest).length * 6.7 + 10} height="20" rx="4" /><text x={right + 9} y={y(latest) + 4}>{inr(latest)}</text></g>
                </svg>
                {note && (
                    <div className="lab-note" data-side={focus.side} style={{ left: `clamp(8.2em, ${noteX / area.width * 100}%, calc(100% - 14.6em))` }}>
                        <strong>{note.title}</strong><span>{note.text}</span><small>{moment.format(prices[focus.index].time)}</small>
                    </div>
                )}
                {active !== null && (
                    <div className="mk-tip" data-side={x(active) < area.width / 2 ? 'right' : 'left'} role="status" style={x(active) < area.width / 2 ? { left: `${(x(active) + 14) / area.width * 100}%` } : { right: `${(area.width - x(active) + 14) / area.width * 100}%` }}>
                        <strong>{moment.format(prices[active].time)}</strong>
                        {resumed && <p>Recording resumed here after {lengthOf(resumed.to - resumed.from)}.</p>}
                        <dl>
                            <div><dt>Price</dt><dd>{inr(prices[active].price)}</dd></div>
                            {candle && <><div><dt>Candle high</dt><dd>{inr(candle.high)}</dd></div><div><dt>Candle low</dt><dd>{inr(candle.low)}</dd></div></>}
                            {strategy === 'SMA_CROSSOVER' && <><div><dt>SMA 5</dt><dd>{inr(indicators.fast[active])}</dd></div><div><dt>SMA 20</dt><dd>{inr(indicators.slow[active])}</dd></div></>}
                            {showRsi && <div><dt>RSI 14</dt><dd>{indicators.rsi[active]?.toFixed(1) ?? '—'}</dd></div>}
                            {value !== undefined && <div><dt>Test account</dt><dd>{inr(value)}</dd></div>}
                        </dl>
                    </div>
                )}
            </div>
        </>
    );
}
