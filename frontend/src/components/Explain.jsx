import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';

const TERMS = {
    market: ['Market order', 'Buys or sells at the current simulated price, after you review and confirm it.'],
    limit: ['Limit order', 'You choose the price. A buy never pays more than your limit, and a sell never accepts less.'],
    stop: ['Stop-loss', 'Sells after the price falls to your trigger, to help limit a loss. The sale price may differ from the trigger.'],
    stopLimit: ['Stop-limit', 'Works like a stop-loss, but never sells below your limit. If the price falls past the limit, the order keeps waiting.'],
    trailing: ['Trailing stop', 'The trigger follows the price up and never moves back down. It sells when the price falls by the distance you choose.'],
    plan: ['Exit plan', 'Sets a take-profit and a stop on the same shares. When one fills, the other is cancelled.'],
    cash: ['Available cash', 'Virtual money you can use for new orders. Cash held for waiting orders is not included.'],
    reserved: ['Held for orders', 'Cash or shares set aside for orders that are waiting. They are released when the order fills, expires or is cancelled.'],
    shares: ['Available shares', 'Shares you can sell now. Shares held for waiting orders are not included.'],
    unrealized: ['Unrealized profit or loss', 'The gain or loss on shares you still own. It changes with the price until you sell.'],
    realized: ['Realized profit or loss', 'The gain or loss locked in by shares you have sold.'],
};

/** A short explanation behind a small button: a shared `term`, or its own `label` and `text`. */
export default function Explain({ term, label, text: own }) {
    const [title, text] = term ? TERMS[term] : [label, own];
    const [open, setOpen] = useState(false);
    const [shift, setShift] = useState(0);
    const root = useRef(null);
    const bubble = useRef(null);
    const id = useId();

    useLayoutEffect(() => {
        if (!open) return;
        const box = bubble.current.getBoundingClientRect();
        const over = box.right - document.documentElement.clientWidth + 12;
        setShift(over > 0 ? -over : box.left < 12 ? 12 - box.left : 0);
    }, [open]);

    useEffect(() => {
        if (!open) return undefined;
        const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
        const escape = event => {
            if (event.key !== 'Escape') return;
            // Close only this, not the panel it sits in.
            event.preventDefault();
            event.stopImmediatePropagation();
            setOpen(false);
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

    return (
        <span className="mk-explain" ref={root}>
            <button type="button" aria-label={`What is ${title.toLowerCase()}?`} aria-expanded={open} aria-controls={id}
                onClick={() => { setShift(0); setOpen(!open); }}><Info aria-hidden="true" /></button>
            {open && <span id={id} ref={bubble} role="status" style={{ marginLeft: shift }}><b>{title}</b>{text}</span>}
        </span>
    );
}

/** A dialog that opens as soon as it is mounted. */
export function Modal({ title, className = '', onClose, locked = false, closable = true, children }) {
    const dialog = useRef(null);
    const openedAt = useRef(0);
    const id = useId();
    useEffect(() => {
        const element = dialog.current;
        openedAt.current = performance.now();
        const opener = document.activeElement;
        element.showModal();
        return () => {
            element.close();
            if (opener?.isConnected) opener.focus({ preventScroll: true });
        };
    }, []);
    return (
        <dialog ref={dialog} className={`mk-dialog ${className}`} aria-labelledby={id}
            onCancel={event => { event.preventDefault(); if (!locked) onClose(); }}
            onClose={() => {
                // Browsers let a second Escape close a dialog without asking.
                if (!dialog.current) return;
                if (locked) dialog.current.showModal();
                else onClose();
            }}
            onClick={event => {
                // The second half of a double click must not close what the first half opened.
                if (event.target === dialog.current && !locked && performance.now() - openedAt.current > 600) onClose();
            }}>
            <div>
                <header><h2 id={id}>{title}</h2>{closable && <button type="button" className="mk-close-button" aria-label="Close" disabled={locked} onClick={onClose}><X aria-hidden="true" /></button>}</header>
                {children}
            </div>
        </dialog>
    );
}

export function ChartGuide({ onClose }) {
    return (
        <Modal title="Understand this chart" onClose={onClose}>
            <div className="mk-lesson">
                <svg viewBox="0 0 250 150" role="img" aria-label="A rising candle and a falling candle with their prices labelled">
                    <g className="mk-up"><path className="mk-wick" d="M80 14V136" /><rect className="mk-body" x="66" y="42" width="28" height="66" rx="2" /></g>
                    <g className="mk-down"><path className="mk-wick" d="M170 14V136" /><rect className="mk-body" x="156" y="42" width="28" height="66" rx="2" /></g>
                    <text x="125" y="18" textAnchor="middle">Highest</text><text x="125" y="138" textAnchor="middle">Lowest</text>
                    <text x="58" y="47" textAnchor="end">Close</text><text x="58" y="111" textAnchor="end">Open</text>
                    <text x="192" y="47">Open</text><text x="192" y="111">Close</text>
                </svg>
                <dl>
                    <div><dt>Candles</dt><dd>Each candle covers one period, such as 15 minutes. Green means the price ended higher than it started. Red means it ended lower.</dd></div>
                    <div><dt>Line</dt><dd>Joins the last price of each period. It is the easiest way to see the overall direction.</dd></div>
                    <div><dt>Breaks</dt><dd>A small double slash under the chart marks a pause when the simulator recorded no prices. The pause is shortened, and a line chart crosses it with dashes.</dd></div>
                    <div><dt>Averages and RSI</dt><dd>Averages smooth out small moves. RSI shows how strong recent moves are. Find both under Indicators in Advanced view.</dd></div>
                </dl>
            </div>
            <p className="mk-hint">Point at a candle or tap it to see its prices. Past prices do not tell you what happens next.</p>
        </Modal>
    );
}
