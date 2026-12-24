import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

import { inr, pct } from '../utils/format.js';
import { levelDomain, snapPrice, spreadLabels } from '../utils/priceLevels.js';

const LABEL = 30;

/** While a level is dragged the chart keeps its scale, so the price stays under the pointer. */
export function usePriceLevels(domain, levels, price) {
    const [held, setHeld] = useState(null);
    const wide = levelDomain(domain, levels, price);
    return { domain: held ?? wide, hold: on => setHeld(on ? wide : null) };
}

/**
 * Names each price on the chart. A level with `onMove` can be dragged, or moved with the arrow keys.
 * Moving one only changes the form it belongs to.
 */
export function PriceLevels({ levels, price, frame, onHold }) {
    const { y, low, high, top, bottom, height, unit } = frame;
    const drag = useRef(null);
    const inside = value => Math.max(top, Math.min(bottom, y(value)));
    const places = spreadLabels(levels.map(level => inside(level.price)), LABEL, top + LABEL / 2, bottom - LABEL / 2);

    function start(event, level) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { at: event.clientY, price: Math.max(low, Math.min(high, level.price)), moved: false };
    }
    function move(event, level) {
        const held = drag.current;
        if (!held || (!held.moved && Math.abs(event.clientY - held.at) < 3)) return;
        if (!held.moved) {
            held.moved = true;
            onHold(true);
        }
        const by = (held.at - event.clientY) / unit / (bottom - top) * (high - low);
        level.onMove(snapPrice(Math.max(low, Math.min(high, held.price + by)), high - low, level.tick));
    }
    function stop() {
        if (drag.current?.moved) onHold(false);
        drag.current = null;
    }
    function key(event, level) {
        const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
        if (!by) return;
        event.preventDefault();
        level.onMove(Math.max(.01, level.price + by * Number(snapPrice(price / 1000, price / 5, level.tick))).toFixed(2));
    }

    return (
        <div className="mk-levels">
            {levels.map((level, index) => {
                const off = level.price > high ? 'above' : level.price < low ? 'below' : null;
                const text = (
                    <>
                        {level.onMove && <GripVertical aria-hidden="true" />}
                        <b>{level.label}</b>
                        <span>{inr(level.price)}</span>
                        {level.away !== false && <small>{pct((level.price - price) / price * 100)}</small>}
                        {off === 'above' ? <ArrowUp aria-label="above the chart" /> : off === 'below' ? <ArrowDown aria-label="below the chart" /> : null}
                    </>
                );
                const shared = { className: 'mk-level-label', 'data-tone': level.tone, style: { top: `${places[index] / height * 100}%` } };
                return level.onMove ? (
                    <div key={level.key} {...shared} data-move="" role="slider" tabIndex={0} aria-orientation="vertical" title="Drag to change this price"
                        aria-label={`${level.label} price`} aria-valuemin={0} aria-valuemax={Math.ceil(price * 10)} aria-valuenow={level.price} aria-valuetext={inr(level.price)}
                        onPointerDown={event => start(event, level)} onPointerMove={event => move(event, level)} onPointerUp={stop} onPointerCancel={stop}
                        onKeyDown={event => key(event, level)}>{text}</div>
                ) : <div key={level.key} {...shared}>{text}</div>;
            })}
        </div>
    );
}
