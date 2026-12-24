import { AlertCircle, LoaderCircle, RotateCw } from 'lucide-react';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';

/** Says why the page is waiting. Shows nothing while TradeFlow is reachable. */
export default function BackendConnection({ inline = false, note }) {
    const { status, message, ready, retry } = useBackendReadiness();
    if (ready) return null;
    const unavailable = status === 'unavailable';
    return (
        <div className="conn" data-inline={inline || undefined} data-state={unavailable ? 'unavailable' : 'waiting'} role="status" aria-live="polite" aria-atomic="true">
            {unavailable ? <AlertCircle aria-hidden="true" /> : <LoaderCircle className="spin" aria-hidden="true" />}
            <span>{message}{note && ` ${note}`}</span>
            {unavailable && <button type="button" onClick={retry}><RotateCw aria-hidden="true" />Retry</button>}
        </div>
    );
}
