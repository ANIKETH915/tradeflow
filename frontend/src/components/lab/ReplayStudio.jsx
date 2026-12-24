import { useState } from 'react';
import { ChartCandlestick, ChartLine, ChevronLeft, ChevronRight, Fullscreen, Pause, Play, RotateCcw, Shrink, SkipForward } from 'lucide-react';

import { Segment } from '../PageParts.jsx';
import ReplayChart from './ReplayChart.jsx';
import { describeEvent } from './words.js';
import useFullView from '../../hooks/useFullView.js';
import { moment } from '../TerminalPlot.jsx';
import { strategyOf } from '../../utils/replay.js';

function Timeline({ study, strategy, replay }) {
    const { index, last, seek } = replay;
    const fills = study.results[strategy].events.filter(event => event.kind === 'fill');
    const place = position => `${last ? position / last * 100 : 0}%`;
    return (
        <div className="lab-track" style={{ '--at': place(index) }}>
            <i aria-hidden="true" />
            {/* What a later trade was stays hidden until the replay reaches it. */}
            {fills.map(event => <b key={event.index} aria-hidden="true" data-side={event.index <= index ? event.side : undefined} style={{ left: place(event.index) }} />)}
            <input type="range" min="0" max={last} step="1" value={index} aria-label="Replay position" aria-valuetext={moment.format(study.prices[index].time)} onChange={event => seek(Number(event.target.value))}
                onKeyDown={event => {
                    const by = { PageUp: 1, PageDown: -1 }[event.key];
                    if (by) { event.preventDefault(); seek(index + by * Math.max(1, Math.round(last / 20))); }
                }} />
        </div>
    );
}

export default function ReplayStudio({ study, strategy, replay, name, label, children }) {
    const [kind, setKind] = useState('candles');
    const [close, setClose] = useState(false);
    const { card, expander, full, toggleFull } = useFullView();
    const ready = study?.prices.length > 1;
    const { index, playing, last, ended } = replay;
    const result = ready ? study.results[strategy] : null;
    const events = result?.events ?? [];
    const reached = events.filter(event => event.index <= index);
    const next = events.find(event => event.index > index);
    const newest = reached.at(-1);
    const previous = reached.findLast(event => event.index < index) ?? (index > 0 ? { index: 0 } : null);
    // While playing, a trade is explained only while it is recent.
    const recent = newest && (ended || index - newest.index <= Math.max(2, playing ? last / 28 : 0)) ? newest : null;
    const said = newest ? describeEvent(newest, strategy) : null;

    return (
        <section className="mk-card mk-chart lab-studio" ref={card} data-full={full || undefined} aria-labelledby="lab-studio">
            <header className="mk-panel-title">
                <div><h2 id="lab-studio">Market Replay Studio</h2><p>{label}</p></div>
                <div className="lab-view">
                    <Segment label="Part of the period" value={close} onChange={setClose} options={[[false, 'Whole period'], [true, 'Close-up']]} />
                    <div className="ov-segment mk-kinds" role="group" aria-label="Chart type">
                        <button type="button" aria-pressed={kind === 'candles'} title="Candles" aria-label="Candles" onClick={() => setKind('candles')}><ChartCandlestick aria-hidden="true" /></button>
                        <button type="button" aria-pressed={kind === 'line'} title="Line" aria-label="Line" onClick={() => setKind('line')}><ChartLine aria-hidden="true" /></button>
                    </div>
                    <button type="button" className="mk-tool" ref={expander} onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen chart'} title={full ? 'Exit full screen' : 'Full screen'}>{full ? <Shrink aria-hidden="true" /> : <Fullscreen aria-hidden="true" />}</button>
                </div>
            </header>
            {!ready ? children : (
                <>
                    {children}
                    <ReplayChart {...{ study, strategy, index, close, kind, name }} focus={recent} />
                    <div className="lab-replay" role="group" aria-label="Replay controls">
                        <button type="button" className="ov-button ov-primary" onClick={playing ? replay.pause : replay.play}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}{playing ? 'Pause' : index > 0 && !ended ? 'Resume' : 'Play'}</button>
                        <button type="button" className="mk-tool" disabled={!index} aria-label="Restart replay" title="Restart" onClick={() => replay.seek(0)}><RotateCcw aria-hidden="true" /></button>
                        <button type="button" className="mk-tool" disabled={!previous} aria-label="Previous event" onClick={() => replay.seek(previous.index)}><ChevronLeft aria-hidden="true" /><span>Previous</span></button>
                        <button type="button" className="mk-tool" disabled={!next} aria-label="Next event" onClick={() => replay.seek(next.index)}><span>Next</span><ChevronRight aria-hidden="true" /></button>
                        <button type="button" className="mk-tool" disabled={ended} aria-label="Show the whole period" title="Show the whole period" onClick={() => replay.seek(last)}><SkipForward aria-hidden="true" /></button>
                        <Timeline {...{ study, strategy, replay }} />
                        <Segment label="Replay speed" value={replay.speed} onChange={replay.setSpeed} options={[[.5, '0.5×'], [1, '1×'], [2, '2×'], [4, '4×']]} />
                        <p className="lab-status">
                            <b>{moment.format(study.prices[index].time)}</b>
                            <span>{Math.round(last ? index / last * 100 : 100)}% of the period</span>
                            <span aria-live={playing ? 'off' : 'polite'}>{!result.data ? 'Price replay' : !events.length ? `No ${strategyOf(strategy).name} signals in this period`
                                : !newest ? `${events.length} ${events.length === 1 ? 'event' : 'events'} ahead` : `Event ${reached.length} of ${events.length}: ${said.title}`}</span>
                        </p>
                    </div>
                </>
            )}
        </section>
    );
}
