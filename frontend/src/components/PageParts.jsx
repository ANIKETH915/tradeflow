import { useCallback, useRef, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';

import { Toast } from './MarketTrade.jsx';
import useDismiss from '../hooks/useDismiss.js';

/** The title, actions and guide at the top of a page. */
export function PageHead({ title, text, tools, children }) {
    return (
        <header className="pg-head">
            <div><h1>{title}</h1><p>{text}</p></div>
            {children && <div className="pg-actions mk-tools">{children}</div>}
            <div className="pg-tools mk-tools">{tools}</div>
        </header>
    );
}

/** Short messages that appear over the page. */
export function useNote() {
    const [note, setNote] = useState(null);
    const notify = useCallback((text, error = false) => setNote({ text, error }), []);
    return [note && <div className="mk-toasts"><Toast {...note} onClose={() => setNote(null)} /></div>, notify];
}

/** Buttons that choose one option. */
export function Segment({ label, options, value, onChange, className = '' }) {
    return (
        <div className={`ov-segment ${className}`} role="group" aria-label={label}>
            {options.map(([key, text, name]) => (
                <button type="button" key={key} aria-pressed={value === key} aria-label={name} onClick={() => onChange(key)}>{text}</button>
            ))}
        </div>
    );
}

/** Files to download, each as [key, name, what it contains]. */
export function ExportMenu({ label = 'Export CSV', files, disabled, onExport }) {
    const [open, setOpen] = useState(false);
    const root = useRef(null);
    const button = useRef(null);
    useDismiss(open, () => setOpen(false), root, button);
    return (
        <div className="mk-indicators an-export" ref={root}>
            <button type="button" ref={button} className="ov-button" disabled={disabled} aria-expanded={open} aria-controls="pg-export" onClick={() => setOpen(!open)}><Download aria-hidden="true" />{label}<ChevronDown aria-hidden="true" /></button>
            {open && (
                <div className="mk-menu" id="pg-export" role="group" aria-label="Files to export">
                    {files.map(([key, name, text]) => (
                        <button type="button" key={key} onClick={() => { setOpen(false); button.current?.focus(); onExport(key); }}><span><b>{name}</b><small>{text}</small></span></button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function PageSkeleton() {
    return <div className="mk pg" role="status" aria-label="Loading your account"><div className="ov-bone pg-bone-head" /><div className="ov-bone pg-bone-tall" /><div className="ov-bone pg-bone-head" /></div>;
}

/** Portfolio and its performance are two views of the same account. */
export const PageTabs = ({ page, onNavigate }) => (
    <Segment label="Portfolio pages" value={page} onChange={next => next !== page && onNavigate(next)} options={[['portfolio', 'Portfolio'], ['analytics', 'Analytics']]} />
);
