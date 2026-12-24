import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';

import { inr, pct, tone } from '../utils/format.js';
import { ticks } from '../utils/overview.js';
import { lineSegments } from '../utils/terminalChart.js';
import PauseMark, { pauseText } from './PauseMark.jsx';
import { lengthOf } from '../utils/equity.js';
import { PriceLevels, usePriceLevels } from './PriceLevels.jsx';
import { chartDomain, layoutBars, panView, placePauses, timeMarks, windowOf, zoomView } from '../utils/chartView.js';

export const AVERAGES = [['sma20', 'SMA 20'], ['sma50', 'SMA 50'], ['ema20', 'EMA 20']];

const whole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
export const moment = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const TOP = 14;
const AXIS = 28;
const RSI = 84;
const RSI_GAP = 22;

/** The drawing area in 16ths of its text size, so the chart grows with the text around it. */
export function useArea() {
    const ref = useRef(null);
    const [area, setArea] = useState({ width: 640, height: 360, unit: 1 });
    useEffect(() => {
        const element = ref.current;
        function measure() {
            const unit = parseFloat(getComputedStyle(element).fontSize) / 16;
            const width = Math.floor(element.clientWidth / unit);
            const height = Math.floor(element.clientHeight / unit);
            // A minimised window reports nothing; the last good size is kept until it returns.
            if (width < 50 || height < 50) return;
            setArea(old => (old.width === width && old.height === height && old.unit === unit ? old : { width, height, unit }));
        }
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    return [ref, area];
}

/** All rising candles are one shape and all falling ones another, which keeps long ranges quick to draw. */
function candlePaths(bars, x, y, width) {
    const paths = { up: ['', ''], down: ['', ''] };
    for (const bar of bars) {
        const side = Number(bar.close) >= Number(bar.open) ? 'up' : 'down';
        const middle = x(bar).toFixed(2);
        const top = Math.min(y(bar.open), y(bar.close));
        const height = Math.max(2, Math.abs(y(bar.open) - y(bar.close)));
        paths[side][0] += `M${middle} ${y(bar.high).toFixed(2)}V${y(bar.low).toFixed(2)}`;
        paths[side][1] += `M${(x(bar) - width / 2).toFixed(2)} ${top.toFixed(2)}h${width.toFixed(2)}v${height.toFixed(2)}h${(-width).toFixed(2)}Z`;
    }
    return Object.entries(paths);
}

const trace = points => points.map(([px, py], step) => `${step ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join('');
const under = (points, bottom) => `${trace(points)}L${points.at(-1)[0].toFixed(1)} ${bottom}L${points[0][0].toFixed(1)} ${bottom}Z`;

/** Closing prices. A dashed line crosses each pause in recording, so it is never mistaken for recorded prices. */
function CloseLine({ bars, pauses, x, y, fill, bottom }) {
    const runs = lineSegments(bars, 'close', pauses, x, y);
    return (
        <>
            {bars.length > 1 && <path className="mk-area" fill={fill} d={under(runs.flat(), bottom)} />}
            {runs.map((run, index) => (
                <g key={run[0][0]}>
                    {index > 0 && <path className="mk-close mk-bridge" d={trace([runs[index - 1].at(-1), run[0]])} />}
                    {run.length === 1 ? <circle className="mk-dot" cx={run[0][0]} cy={run[0][1]} r="3" />
                        : <><path className="mk-area" fill={fill} d={under(run, bottom)} /><path className="mk-close" d={trace(run)} /></>}
                </g>
            ))}
        </>
    );
}

/** Indicators are calculated from one recorded candle to the next, so they continue across pauses. */
const Indicator = ({ bars, field, x, y }) => lineSegments(bars, field, NONE, x, y).map(run => (run.length === 1
    ? <circle key={run[0][0]} className={`mk-dot mk-${field}`} cx={run[0][0]} cy={run[0][1]} r="2.5" />
    : <path key={run[0][0]} className={`mk-line mk-${field}`} d={trace(run)} />));

/** The recorded prices. It redraws only when its candles, size or settings change, not as the pointer moves. */
const Prices = memo(function Prices({ bars, kind, averages, showRsi, pauses, frame, fill }) {
    const { x, y, rsiY, slot, bottom } = frame;
    return (
        <g>
            {kind === 'candles' ? candlePaths(bars, x, y, Math.max(1, Math.min(24, slot * .68))).map(([side, [wicks, bodies]]) => (
                <g key={side} className={`mk-${side}`}><path className="mk-wick" d={wicks} /><path className="mk-body" d={bodies} /></g>
            )) : <CloseLine {...{ bars, pauses, x, y, fill, bottom }} />}
            {averages.map(([key]) => <Indicator key={key} field={key} {...{ bars, x, y }} />)}
            {showRsi && <Indicator field="rsi14" y={rsiY} {...{ bars, x }} />}
        </g>
    );
});

function Tag({ x, y, children, className }) {
    return (
        <g className={`mk-tag ${className}`}>
            <rect x={x} y={y - 10} width={children.length * 6.7 + 10} height="20" rx="4" />
            <text x={x + 5} y={y + 4}>{children}</text>
        </g>
    );
}

const NONE = new Set();
const describe = (bar, pause) => `${pause ? `${pauseText(pause, 'prices', 'at least ')} ` : ''}${readBar(bar)}`;
const readBar = bar => `${moment.format(Date.parse(bar.start))}. Open ${inr(bar.open)}, high ${inr(bar.high)}, low ${inr(bar.low)}, close ${inr(bar.close)}.`;

function Tip({ bar, pause, averages, showRsi, style, right }) {
    const change = Number(bar.close) - Number(bar.open);
    return (
        <div className="mk-tip" style={style} data-side={right ? 'right' : 'left'} aria-hidden="true">
            <strong>{moment.format(Date.parse(bar.start))}{bar.forming && <em>Still forming</em>}</strong>
            <dl>
                {[['Open', bar.open], ['High', bar.high], ['Low', bar.low], ['Close', bar.close]].map(([label, value]) => (
                    <div key={label}><dt>{label}</dt><dd>{inr(value)}</dd></div>
                ))}
                <div><dt>Change</dt><dd className={tone(Math.round(change / bar.open * 10000))}>{pct(change / bar.open * 100)}</dd></div>
                {averages.map(([key, label]) => <div key={key}><dt className={`mk-key mk-${key}`}>{label}</dt><dd>{bar[key] == null ? '—' : inr(bar[key])}</dd></div>)}
                {showRsi && <div><dt className="mk-key mk-rsi14">RSI 14</dt><dd>{bar.rsi14 == null ? '—' : Number(bar.rsi14).toFixed(1)}</dd></div>}
            </dl>
            {pause && <p>Recording resumed here after at least {lengthOf(pause.to - pause.from)}.</p>}
        </div>
    );
}

/**
 * Recorded simulated prices. Mount it with the stock, range and interval as its key.
 * `view` is null while the whole range is shown.
 */
export default function TerminalPlot({ result, price, kind, indicators, advanced, view, onView, levels, zones }) {
    const [ref, area] = useArea();
    const [cursor, setCursor] = useState(null);
    const [guide, setGuide] = useState(null);
    const [gapAt, setGapAt] = useState(null);
    const [spoken, setSpoken] = useState('');
    const svg = useRef(null);
    const pointers = useRef(new Map());
    const gesture = useRef(null);
    const id = useId();

    const { bars, intervalSeconds: seconds } = result;
    const showRsi = indicators.includes('rsi14');
    const averages = useMemo(() => AVERAGES.filter(([key]) => indicators.includes(key)), [indicators]);
    const layout = useMemo(() => layoutBars(bars, seconds), [bars, seconds]);
    const pauses = useMemo(() => new Set(layout.breaks.map(pause => pause.start)), [layout]);
    const left = 6;
    const right = area.width - 86;
    const shown = windowOf(layout, bars, view, right - left);
    const { first, last, span } = shown;

    const visible = useMemo(() => bars.filter((_, index) => index >= first && index <= last),
        [bars, first, last]);
    const atLatest = last >= layout.total - 1;
    const drawn = usePriceLevels(chartDomain(visible, averages.map(([key]) => key), atLatest ? price : 0), levels, price);
    const [low, high] = drawn.domain;

    const frame = useMemo(() => {
        const slotOf = new Map(bars.map((bar, index) => [bar.start, index]));
        const slot = (right - left) / span;
        const end = area.height - AXIS;
        const rsiTop = end - RSI;
        const bottom = showRsi ? rsiTop - RSI_GAP : end;
        return {
            slot, end, rsiTop, bottom,
            place: at => left + (at - first + .5) * slot,
            x: bar => left + (slotOf.get(bar.start) - first + .5) * slot,
            y: value => bottom - (Number(value) - low) / (high - low) * (bottom - TOP),
            rsiY: value => end - Number(value) / 100 * RSI,
        };
    }, [bars, first, span, low, high, right, area.height, showRsi]);
    const { slot, end, rsiTop, bottom, place, x, y, rsiY } = frame;

    const breaks = layout.breaks.filter(pause => pause.slot > first && pause.slot < last);
    const pauseX = pause => place(pause.slot);
    const active = visible.find(bar => bar.start === cursor) ?? null;
    const latest = bars.at(-1);
    const read = active ?? visible.at(-1) ?? latest;
    const axis = ticks(low, high, Math.max(3, Math.min(7, Math.round((bottom - TOP) / 58))));
    const axisLabel = axis.length > 1 && axis[1] - axis[0] < 1 ? inr : value => whole.format(value);
    const marks = timeMarks(visible, x, Math.min(right - left, visible.length * slot), 78, breaks.length > 0);
    // Pauses are shortened, so the time covered comes from the candles and not from how many there are.
    const longSpan = visible.length > 1 && Date.parse(visible.at(-1).start) - Date.parse(visible[0].start) > 172800000;
    const priceY = price > 0 && atLatest ? y(price) : null;
    const rising = Number(latest.close) >= Number(latest.open);
    // A label under a price tag would only show through at its edges.
    const clear = (at, tag) => tag === null || Math.abs(at - tag) > 16;
    const strengthY = showRsi && read.rsi14 != null ? rsiY(read.rsi14) : null;

    const local = event => {
        const box = svg.current.getBoundingClientRect();
        return [(event.clientX - box.left) / area.unit, (event.clientY - box.top) / area.unit];
    };
    const slotAt = px => (px - left) / slot + first - .5;

    function inspect(event) {
        const [px, py] = local(event);
        let nearest = null;
        for (const bar of visible) {
            if (!nearest || Math.abs(x(bar) - px) < Math.abs(x(nearest) - px)) nearest = bar;
        }
        // A pause has its own tooltip beside its mark, or anywhere along its line when candles are wide enough.
        const reach = py > bottom - 12 && py < bottom + 12 ? 7 : Math.min(5, slot * .16);
        const pause = breaks.filter(item => Math.abs(pauseX(item) - px) <= reach)
            .sort((a, b) => Math.abs(pauseX(a) - px) - Math.abs(pauseX(b) - px))[0] ?? null;
        setGapAt(pause?.start ?? null);
        setCursor(pause ? null : nearest?.start ?? null);
        setGuide(!pause && py > TOP - 6 && py < bottom ? py : null);
    }
    function leave() {
        setCursor(null);
        setGuide(null);
        setGapAt(null);
    }
    const spread = () => {
        const [a, b] = [...pointers.current.values()];
        return Math.max(12, Math.abs(a - b));
    };

    function down(event) {
        const [px] = local(event);
        pointers.current.set(event.pointerId, px);
        if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            gesture.current = { kind: 'pinch', spread: spread(), shown, focus: slotAt((a + b) / 2) };
            leave();
        } else if (event.pointerType === 'mouse' && event.button === 0) {
            gesture.current = { kind: 'drag', px, shown, moved: false };
        } else {
            inspect(event);
        }
    }
    function move(event) {
        const [px] = local(event);
        if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, px);
        const held = gesture.current;
        if (held?.kind === 'pinch') {
            if (pointers.current.size === 2) onView(zoomView(layout, bars, held.shown, held.spread / spread(), held.focus));
            return;
        }
        if (held?.kind === 'drag' && (held.moved || Math.abs(px - held.px) > 5)) {
            if (!held.moved) {
                held.moved = true;
                event.currentTarget.setPointerCapture(event.pointerId);
                leave();
            }
            if (held.shown.canGoBack || held.shown.canGoForward) onView(panView(layout, bars, held.shown, (held.px - px) / slot));
            return;
        }
        inspect(event);
    }
    function up(event) {
        pointers.current.delete(event.pointerId);
        if (pointers.current.size === 0) gesture.current = null;
    }

    const wheel = useRef(null);
    wheel.current = event => {
        // The wheel alone always scrolls the page. Ctrl, or a trackpad pinch, zooms the chart.
        if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            const inward = event.deltaY < 0;
            if (inward ? shown.canZoomIn : shown.canZoomOut) onView(zoomView(layout, bars, shown, inward ? .85 : 1.18, slotAt(local(event)[0])));
        } else if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && (shown.canGoBack || shown.canGoForward)) {
            event.preventDefault();
            onView(panView(layout, bars, shown, Math.sign(event.deltaX) * Math.max(1, Math.abs(event.deltaX) / slot / 2)));
        }
    };
    useEffect(() => {
        const element = svg.current;
        const onWheel = event => wheel.current(event);
        element.addEventListener('wheel', onWheel, { passive: false });
        return () => element.removeEventListener('wheel', onWheel);
    }, []);

    const zoom = factor => onView(zoomView(layout, bars, shown, factor, shown.canGoForward ? (first + last) / 2 : last));
    const pan = share => onView(panView(layout, bars, shown, share * span));

    function key(event) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const index = visible.indexOf(active ?? visible.at(-1));
        const actions = {
            '+': () => shown.canZoomIn && zoom(.7), '=': () => shown.canZoomIn && zoom(.7), '-': () => shown.canZoomOut && zoom(1.4),
            0: () => onView(null), Escape: () => (cursor ? leave() : null),
        };
        if (event.key === 'Escape' && !cursor) return;
        if (event.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
            event.preventDefault();
            pan(event.key === 'ArrowLeft' ? -.25 : .25);
            return;
        }
        const to = { ArrowLeft: active ? index - 1 : index, ArrowRight: index + 1, Home: 0, End: visible.length - 1 }[event.key];
        if (to !== undefined) {
            event.preventDefault();
            const bar = visible[Math.max(0, Math.min(visible.length - 1, to))];
            setCursor(bar.start);
            setGuide(null);
            setGapAt(null);
            setSpoken(describe(bar, breaks.find(pause => pause.start === bar.start)));
        } else if (actions[event.key]) {
            event.preventDefault();
            event.stopPropagation();
            actions[event.key]();
        }
    }

    const shownCount = visible.length;
    const gap = breaks.find(pause => pause.start === gapAt);
    return (
        <>
            {(averages.length > 0 || advanced) && (
                <p className="mk-readout">
                    {advanced && [['O', read.open], ['H', read.high], ['L', read.low], ['C', read.close]].map(([label, value]) => (
                        <span key={label}>{label} <b>{inr(value)}</b></span>
                    ))}
                    {averages.map(([name, label]) => <span key={name} className={`mk-key mk-${name}`}>{label} {read[name] == null ? `after ${name.slice(3)} candles` : <b>{inr(read[name])}</b>}</span>)}
                </p>
            )}
            <div className="mk-plot" ref={ref}>
                <svg ref={svg} viewBox={`0 0 ${area.width} ${area.height}`} tabIndex={0} role="img"
                    aria-label={`${kind === 'candles' ? 'Candlestick' : 'Line'} chart of simulated prices, ${shownCount} candles from ${moment.format(Date.parse(visible[0]?.start ?? latest.start))}. Latest price ${inr(price)}.`}
                    aria-describedby={`${id}-keys`}
                    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onBlur={leave}
                    onPointerLeave={event => { if (event.pointerType === 'mouse') leave(); }}>
                    <defs>
                        <linearGradient id={id} x1="0" x2="0" y1={TOP} y2={bottom} gradientUnits="userSpaceOnUse">
                            <stop offset="0" stopColor="var(--accent)" stopOpacity=".2" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
                        </linearGradient>
                        <clipPath id={`${id}-clip`}><rect x={left} y="0" width={right - left} height={area.height} /></clipPath>
                    </defs>
                    {axis.map(value => (
                        <g key={value}><line className="mk-grid" x1={left} x2={right} y1={y(value)} y2={y(value)} />{clear(y(value), priceY) && !levels?.some(level => !clear(y(value), y(level.price))) && <text x={right + 9} y={y(value) + 4}>{axisLabel(value)}</text>}</g>
                    ))}
                    {marks.map(({ bar, newDay }, index) => (
                        <g key={bar.start}>
                            <line className="mk-grid" x1={x(bar)} x2={x(bar)} y1={TOP} y2={end} />
                            <text x={x(bar)} y={area.height - 8} className={newDay ? 'mk-day' : undefined}
                                textAnchor={index === 0 && x(bar) < 40 ? 'start' : x(bar) > right - 20 ? 'end' : 'middle'}>
                                {newDay || (index === 0 && longSpan) ? day.format(Date.parse(bar.start)) : clock.format(Date.parse(bar.start))}
                            </text>
                        </g>
                    ))}
                    {placePauses(breaks, pauseX).map(({ pause, ...at }) => <PauseMark key={pause.start} {...at} top={TOP} bottom={bottom} />)}
                    {gap && <path className="mk-pause-active" d={`M${pauseX(gap)} ${TOP}V${bottom}`} />}
                    {showRsi && (
                        <g className="mk-rsi">
                            <line className="mk-divide" x1={left} x2={right} y1={rsiTop - RSI_GAP / 2 - 6} y2={rsiTop - RSI_GAP / 2 - 6} />
                            <rect x={left} width={right - left} y={rsiY(70)} height={rsiY(30) - rsiY(70)} />
                            {[70, 30].map(value => <g key={value}><line x1={left} x2={right} y1={rsiY(value)} y2={rsiY(value)} />{clear(rsiY(value), strengthY) && <text x={right + 9} y={rsiY(value) + 4}>{value}</text>}</g>)}
                            <text className="mk-label" x={left + 4} y={rsiTop + 4}>RSI 14{read.rsi14 == null ? ' · needs 15 candles' : ''}</text>
                        </g>
                    )}
                    <g clipPath={`url(#${id}-clip)`}>
                        {zones?.map(zone => {
                            const [a, b] = [zone.from, zone.to].map(value => Math.max(TOP, Math.min(bottom, y(value))));
                            return <rect key={zone.key} className="mk-zone" data-tone={zone.tone} x={left} width={right - left} y={Math.min(a, b)} height={Math.abs(a - b)} />;
                        })}
                        {active && <rect className="mk-column" x={x(active) - Math.max(3, slot / 2)} width={Math.max(6, slot)} y={TOP} height={end - TOP} />}
                        <Prices bars={visible} fill={`url(#${id})`} {...{ kind, averages, showRsi, pauses, frame }} />
                    </g>
                    {levels?.filter(level => level.price >= low && level.price <= high).map(level => (
                        <g key={level.key} className="mk-level" data-tone={level.tone}>
                            <line x1={left} x2={right} y1={y(level.price)} y2={y(level.price)} />
                            <Tag x={right + 4} y={y(level.price)} className="mk-level-tag">{inr(level.price)}</Tag>
                        </g>
                    ))}
                    {priceY !== null && priceY > 0 && priceY < bottom + 4 && (
                        <g className={rising ? 'mk-up' : 'mk-down'}>
                            <line className="mk-now" x1={left} x2={right} y1={priceY} y2={priceY} /><Tag x={right + 4} y={priceY} className="mk-price">{inr(price)}</Tag>
                        </g>
                    )}
                    {strengthY !== null && <Tag x={right + 4} y={strengthY} className="mk-strength">{Number(read.rsi14).toFixed(1)}</Tag>}
                    {active && (
                        <g className="mk-cross">
                            <line x1={x(active)} x2={x(active)} y1={TOP} y2={end} />
                            {guide !== null && <line x1={left} x2={right} y1={guide} y2={guide} />}
                            <circle cx={x(active)} cy={y(active.close)} r="3.5" />
                            {guide !== null && <Tag x={right + 4} y={guide} className="mk-at">{inr(low + (bottom - guide) / (bottom - TOP) * (high - low))}</Tag>}
                        </g>
                    )}
                </svg>
                {levels?.length > 0 && <PriceLevels levels={levels} price={price} frame={{ y, low, high, top: TOP, bottom, height: area.height, unit: area.unit }} onHold={drawn.hold} />}
                {gap && (
                    <div className="mk-tip mk-pause-tip" aria-hidden="true" style={pauseX(gap) < area.width / 2 ? { left: `${(pauseX(gap) + 12) / area.width * 100}%` } : { right: `${(area.width - pauseX(gap) + 12) / area.width * 100}%` }}>
                        <strong>No prices for at least {lengthOf(gap.to - gap.from)}</strong>
                        <p>{moment.format(gap.from)} to {moment.format(gap.to)}</p>
                        <p>Prices are recorded only while the simulator runs. Nothing has been filled in.</p>
                    </div>
                )}
                {active && <Tip bar={active} pause={breaks.find(pause => pause.start === active.start)} averages={averages} showRsi={showRsi} right={x(active) < area.width / 2}
                    style={x(active) < area.width / 2 ? { left: `${(x(active) + slot / 2 + 12) / area.width * 100}%` } : { right: `${(area.width - x(active) + slot / 2 + 12) / area.width * 100}%` }} />}
                <p className="sr-only" id={`${id}-keys`}>Left and right arrows read each candle. Plus and minus zoom. Shift with an arrow moves through time. Zero resets the chart.</p>
                <p className="sr-only" aria-live="polite">{spoken}</p>
            </div>
            {breaks.length > 0 && (
                <p className="mk-pause-key"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 11l4 -10M6 11l4 -10" /></svg>
                    {breaks.length === 1 ? '1 pause' : `${breaks.length} pauses`} in recording, shortened. Point at a mark or tap it to see how long.</p>
            )}
            {(advanced || view) && (
                <div className="mk-browse">
                    <button type="button" aria-label="Zoom out" title="Zoom out" disabled={!shown.canZoomOut} onClick={() => zoom(1.4)}><ZoomOut aria-hidden="true" /></button>
                    <button type="button" aria-label="Zoom in" title="Zoom in" disabled={!shown.canZoomIn} onClick={() => zoom(.7)}><ZoomIn aria-hidden="true" /></button>
                    <button type="button" aria-label="Older prices" title="Older prices" disabled={!shown.canGoBack} onClick={() => pan(-.5)}><ChevronLeft aria-hidden="true" /></button>
                    <input type="range" aria-label="Browse price history" min="0" max={Math.max(1, layout.total - Math.ceil(span))} step="1"
                        value={Math.max(0, Math.round(first))} disabled={!shown.canGoBack && !shown.canGoForward}
                        aria-valuetext={`Up to ${moment.format(Date.parse((visible.at(-1) ?? latest).start))}`}
                        onChange={event => onView(panView(layout, bars, shown, Number(event.target.value) - Math.round(first)))} />
                    <button type="button" aria-label="Newer prices" title="Newer prices" disabled={!shown.canGoForward} onClick={() => pan(.5)}><ChevronRight aria-hidden="true" /></button>
                    <span>{shownCount === bars.length ? `${bars.length} ${bars.length === 1 ? 'candle' : 'candles'}` : `${shownCount} of ${bars.length} candles`}</span>
                </div>
            )}
        </>
    );
}
