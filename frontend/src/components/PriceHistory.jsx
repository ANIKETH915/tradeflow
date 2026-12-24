import { useEffect, useId, useRef, useState } from 'react';
import { ChartCandlestick, ChartLine, Check, ChevronDown, Fullscreen, RotateCcw, Shrink } from 'lucide-react';

import TerminalPlot, { moment } from './TerminalPlot.jsx';
import useFullView from '../hooks/useFullView.js';
import { INTERVALS, RANGES } from '../hooks/useTradingDesk.js';

const INDICATORS = [
    ['sma20', 'SMA 20', 'The average closing price of the last 20 candles. Shows the short-term direction.', 20],
    ['sma50', 'SMA 50', 'The average of the last 50 candles. It moves slowly and shows the longer direction.', 50],
    ['ema20', 'EMA 20', 'An average of 20 candles that gives recent prices more weight, so it reacts sooner.', 20],
    ['rsi14', 'RSI 14', 'The strength of recent moves from 0 to 100. Above 70 is a strong rise, below 30 a strong fall.', 15],
];

function IndicatorMenu({ chosen, bars, onChange }) {
    const [open, setOpen] = useState(false);
    const root = useRef(null);
    const button = useRef(null);
    const id = useId();
    useEffect(() => {
        if (!open) return undefined;
        const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
        const escape = event => {
            if (event.key !== 'Escape') return;
            event.stopImmediatePropagation();
            setOpen(false);
            button.current?.focus();
        };
        document.addEventListener('pointerdown', outside);
        document.addEventListener('focusin', outside);
        document.addEventListener('keydown', escape, true);
        return () => {
            document.removeEventListener('pointerdown', outside);
            document.removeEventListener('focusin', outside);
            document.removeEventListener('keydown', escape, true);
        };
    }, [open]);
    const toggle = key => onChange(chosen.includes(key) ? chosen.filter(item => item !== key) : [...chosen, key]);
    return (
        <div className="mk-indicators" ref={root}>
            <button type="button" ref={button} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
                Indicators{chosen.length > 0 && <b>{chosen.length}</b>}<ChevronDown aria-hidden="true" />
            </button>
            {open && (
                <div className="mk-menu" id={id} role="group" aria-label="Chart indicators">
                    {INDICATORS.map(([key, label, text, needs]) => (
                        <button type="button" key={key} role="checkbox" aria-checked={chosen.includes(key)} onClick={() => toggle(key)}>
                            <i aria-hidden="true">{chosen.includes(key) && <Check />}</i>
                            <span><b className={`mk-key mk-${key}`}>{label}</b><small>{text}</small>
                                {!bars.some(bar => bar[key] != null) && <small className="mk-needs">Needs {needs} recorded candles. Try a shorter interval.</small>}
                            </span>
                        </button>
                    ))}
                    {chosen.length > 0 && <button type="button" className="mk-clear" onClick={() => onChange([])}>Hide all indicators</button>}
                </div>
            )}
        </div>
    );
}

/** What the trader should know when there is little, old or no history. */
function HistoryNote({ data, range, interval, backendReady, error, onChange, onRetry }) {
    const last = data.bars.at(-1);
    const age = Date.parse(data.asOf) - Date.parse(last.start) - data.intervalSeconds * 1000;
    if (error || !backendReady) {
        return <p className="mk-note" role="status">{backendReady ? <>Showing the last loaded chart. <button type="button" onClick={onRetry}>Try again</button></> : 'Showing the last loaded chart while TradeFlow reconnects.'}</p>;
    }
    if (age > 2 * data.intervalSeconds * 1000 + 60000) {
        return <p className="mk-note" role="status">The last price in this chart was recorded on {moment.format(Date.parse(last.start))}.</p>;
    }
    if (data.bars.length >= 10) return null;
    return (
        <p className="mk-note" role="status">
            More chart history will appear as simulated prices update.
            {range !== '7D' && <button type="button" onClick={() => onChange({ range: '7D', interval: '1H' })}>See 7 days</button>}
            {interval !== '5M' && <button type="button" onClick={() => onChange({ interval: '5M' })}>Use 5 min candles</button>}
        </p>
    );
}

/** `levels` and `zones` mark prices on the chart, and `children` sits above the controls. */
export default function PriceHistory({ stock, chart, view, onChange, backendReady, levels, zones, children }) {
    const { range, interval, kind, mode } = view;
    const advanced = mode === 'advanced';
    const [zoom, setZoom] = useState({ key: '', view: null });
    const { card, expander, full, toggleFull } = useFullView();
    const { data, error, key } = chart;
    const chartView = zoom.key === key ? zoom.view : null;
    const name = RANGES.find(item => item.key === range).name;
    const indicators = advanced ? view.indicators : NONE;

    return (
        <section className="mk-card mk-chart" ref={card} data-full={full || undefined} aria-label={`${stock.companyName} price chart`}>
            {children}
            <div className="mk-toolbar">
                {full && <strong className="mk-full-name">{stock.companyName}</strong>}
                <div className="ov-segment" role="group" aria-label="Chart range">
                    {RANGES.map(item => (
                        <button type="button" key={item.key} aria-pressed={range === item.key} aria-label={`Show the ${item.name}`}
                            onClick={() => onChange({ range: item.key, interval: item.interval })}>{item.key}</button>
                    ))}
                </div>
                <div className="ov-segment mk-kinds" role="group" aria-label="Chart type">
                    <button type="button" aria-pressed={kind === 'candles'} title="Candles" aria-label="Candles" onClick={() => onChange({ kind: 'candles' })}><ChartCandlestick aria-hidden="true" /></button>
                    <button type="button" aria-pressed={kind === 'line'} title="Line" aria-label="Line" onClick={() => onChange({ kind: 'line' })}><ChartLine aria-hidden="true" /></button>
                </div>
                {advanced && (
                    <>
                        <select aria-label="Candle interval" value={interval} onChange={event => onChange({ interval: event.target.value })}>
                            {INTERVALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                        <IndicatorMenu chosen={view.indicators} bars={data?.bars ?? NONE} onChange={next => onChange({ indicators: next })} />
                    </>
                )}
                <span className="mk-push" />
                {chartView && <button type="button" className="mk-tool" onClick={() => setZoom({ key, view: null })}><RotateCcw aria-hidden="true" />Reset</button>}
                <button type="button" className="mk-tool" ref={expander} onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen chart'} title={full ? 'Exit full screen' : 'Full screen'}>
                    {full ? <Shrink aria-hidden="true" /> : <Fullscreen aria-hidden="true" />}<span>{full ? 'Exit' : 'Full screen'}</span>
                </button>
            </div>
            {data?.bars.length ? (
                <>
                    <TerminalPlot key={key} result={data} price={stock.price} view={chartView} onView={next => setZoom({ key, view: next })} {...{ kind, indicators, advanced, levels, zones }} />
                    <HistoryNote {...{ data, range, interval, backendReady, error, onChange }} onRetry={chart.retry} />
                </>
            ) : data ? (
                <div className="ov-blank mk-plot">
                    <h3>No prices in the {name}</h3>
                    <p>More chart history will appear as simulated prices update.</p>
                    {range !== '7D' && <button type="button" className="ov-button" onClick={() => onChange({ range: '7D', interval: '1H' })}>See 7 days</button>}
                </div>
            ) : error || !backendReady ? (
                <div className="ov-blank mk-plot">
                    <h3>Chart unavailable</h3>
                    <p>{error || 'The chart returns when TradeFlow reconnects.'}</p>
                    {backendReady && <button type="button" className="ov-button" onClick={chart.retry}>Try again</button>}
                </div>
            ) : <div className="ov-bone mk-plot" role="status" aria-label="Loading recorded prices" />}
        </section>
    );
}

const NONE = [];
