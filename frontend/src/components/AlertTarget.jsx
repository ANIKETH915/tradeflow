import { useState } from 'react';
import { Bell, BellPlus, Trash2 } from 'lucide-react';

import { Segment } from './PageParts.jsx';
import { normalizeAlertTarget } from '../services/watchlistApi.js';
import { dateTime, inr, pct } from '../utils/format.js';
import { distanceTo } from '../utils/priceLevels.js';

const SPANS = [.02, .05, .1, .2, .5, 1];

/** A price range around the current price, in round steps, that has room for the target. */
function trackOf(price, target) {
    const away = target ? Math.abs(target - price) / price : 0;
    const span = price * (SPANS.find(size => away <= size * .85) ?? away * 1.2);
    const step = Math.max(.01, 10 ** Math.floor(Math.log10(span / 100)));
    return { step, min: Math.max(step, Math.ceil((price - span) / step) * step), max: Math.floor((price + span) / step) * step };
}

/** The current price and the target on one line. Dragging the target only changes the draft. */
export function TargetTrack({ price, target, onMove }) {
    const [held, setHeld] = useState(null);
    const { min, max, step } = held ?? trackOf(price, target);
    const at = value => Math.max(0, Math.min(100, (value - min) / (max - min) * 100));
    const shown = target || price;
    return (
        <div className="wl-track" style={{ '--from': `${Math.min(at(price), at(shown))}%`, '--to': `${Math.max(at(price), at(shown))}%`, '--now': `${at(price)}%` }}>
            <i className="wl-fill" aria-hidden="true" />
            <i className="wl-now" aria-hidden="true" />
            <input type="range" aria-label="Target price" aria-valuetext={target ? inr(target) : 'No target yet'} data-empty={!target || undefined}
                min={min} max={max} step={step} value={shown} onChange={event => onMove(Number(event.target.value).toFixed(2))}
                onPointerDown={() => setHeld({ min, max, step })} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)} />
            <p aria-hidden="true"><span>{inr(min)}</span><span>{inr(max)}</span></p>
        </div>
    );
}

/** Sets or moves one price alert. `draft` is the alert on screen; `saved` is the stored one, if it has been saved. */
export default function AlertTarget({ stock, draft, saved, watch, onDraft, onNew, onSaved, heading = true }) {
    const [error, setError] = useState('');
    const { direction, target } = draft;
    const above = direction === 'ABOVE';
    const price = normalizeAlertTarget(target);
    const value = price ? Number(price) : null;
    const distance = value ? distanceTo(stock.price, value, above) : null;
    const same = watch.alerts.find(alert => alert.symbol === stock.symbol && alert.direction === direction && alert.targetPrice === value);
    const unchanged = Boolean(saved) && same?.id === saved.id;
    // A reached alert stays in the list as a record. Setting the same target again replaces it.
    const reached = same?.triggeredAt ? same : null;
    const change = patch => {
        setError('');
        onDraft({ ...draft, ...patch });
    };
    // On the line, the target's side of the price decides what the alert waits for.
    const move = next => change({ target: next, direction: Number(next) === stock.price ? direction : Number(next) > stock.price ? 'ABOVE' : 'BELOW' });

    async function submit(event) {
        event.preventDefault();
        if (!price) {
            setError('Enter a price above zero with no more than two decimals.');
            return;
        }
        if ((same && !reached) || watch.disabled) return;
        const body = { direction, targetPrice: price };
        const result = await (reached ? watch.repeatAlert(reached.id, stock, body, saved?.id) : saved ? watch.moveAlert(saved.id, stock, body) : watch.createAlert(stock, body));
        if (result) onSaved({ ...draft, id: result.id ?? null });
        else setError('The alert was not saved. Try again.');
    }

    return (
        <form className="wl-target" onSubmit={submit} noValidate>
            {heading && (
                <header className="mk-panel-title">
                    <h2>Distance to target <span>{stock.symbol}</span></h2>
                    {saved && <button type="button" className="ov-link" onClick={onNew}><BellPlus aria-hidden="true" />Add another</button>}
                </header>
            )}
            <div className="wl-line">
                <dl className="wl-figures">
                    <div><dt>Current price</dt><dd>{inr(stock.price)}</dd></div>
                    <div data-state={distance?.met ? 'met' : undefined}>
                        <dt>{distance?.met ? 'Already there' : 'Still to go'}</dt>
                        <dd>{distance ? <>{inr(Math.abs(distance.amount))}<small>{pct(distance.percent)}</small></> : '—'}</dd>
                    </div>
                    <div><dt>Target</dt><dd>{value ? inr(value) : 'Not set'}</dd></div>
                </dl>
                <TargetTrack price={stock.price} target={value} onMove={move} />
                <p className="mk-hint">Drag the marker here or on the chart. An alert goes off once, when a simulated price reaches your target. It never places an order.</p>
            </div>
            <div className="wl-set">
                <div className="wl-fields">
                    <div className="mk-field"><span>Alert me when the price is</span>
                        <Segment className="mk-wide" label="Alert me when the price is" options={[['ABOVE', 'At or above'], ['BELOW', 'At or below']]} value={direction} onChange={next => change({ direction: next })} />
                    </div>
                    <label className="mk-field mk-form"><span>Target price (INR)</span>
                        <input id={heading ? 'wl-target' : undefined} inputMode="decimal" autoComplete="off" value={target} placeholder={String(stock.price)} aria-invalid={Boolean(error)} onChange={event => change({ target: event.target.value })} />
                    </label>
                </div>
                <div className="mk-sizes" role="group" aria-label="Distance from the current price">
                    {[1, 2, 5, 10].map(size => {
                        const next = (stock.price * (1 + (above ? size : -size) / 100)).toFixed(2);
                        return <button type="button" key={size} aria-pressed={target === next} onClick={() => change({ target: next })}>{above ? '+' : '−'}{size}%</button>;
                    })}
                </div>
                {error ? <p className="mk-error" role="alert">{error}</p>
                    : same && !unchanged ? <p className="mk-hint" role="status">{same.triggeredAt ? `This alert went off on ${dateTime(same.triggeredAt)}. Setting it again replaces that record.` : 'You already have this alert.'}</p>
                        : distance?.met && !unchanged ? <p className="mk-hint" role="status">The price already meets this, so the alert would go off right away.</p> : null}
                <div className="wl-buttons">
                    {saved && <button type="button" className="ov-button" disabled={watch.disabled} onClick={() => watch.removeAlert(saved.id)}><Trash2 aria-hidden="true" />Remove</button>}
                    <button type="submit" className="ov-button ov-primary" disabled={watch.disabled || Boolean(same && !reached)}><Bell aria-hidden="true" />{saved ? 'Save new target' : 'Set price alert'}</button>
                </div>
            </div>
        </form>
    );
}
