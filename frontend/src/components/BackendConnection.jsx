import { AlertCircle, CheckCircle2, LoaderCircle, RotateCw } from 'lucide-react';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';

export default function BackendConnection({
    variant = 'banner',
    hideWhenReady = false,
    className = '',
}) {
    const { status, message, ready, retry } = useBackendReadiness();

    if (hideWhenReady && ready) {
        return null;
    }

    const unavailable = status === 'unavailable';
    const isBusy = status === 'checking' || status === 'waking';

    const toneClass = ready
        ? 'border-rule bg-panel text-secondary'
        : unavailable
          ? 'border-[var(--bad)]/40 bg-[var(--bad)]/10 text-ink'
          : 'border-rule bg-panel text-secondary';

    const sizeClass = variant === 'inline'
        ? 'inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium'
        : 'flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-lg border px-3.5 py-2 text-xs font-medium';

    return (
        <div
            className={`${sizeClass} ${toneClass} ${className}`.trim()}
            role="status"
            aria-live="polite"
            aria-atomic="true"
        >
            <span className="inline-flex min-w-0 items-center gap-2">
                {isBusy ? (
                    <LoaderCircle
                        size={14}
                        className="spin shrink-0 text-action"
                        aria-hidden="true"
                    />
                ) : ready ? (
                    <CheckCircle2
                        size={14}
                        className="shrink-0 text-action"
                        aria-hidden="true"
                    />
                ) : (
                    <AlertCircle
                        size={14}
                        className="shrink-0 text-[var(--bad)]"
                        aria-hidden="true"
                    />
                )}
                <span className={ready ? 'text-ink' : unavailable ? 'text-ink' : 'text-secondary'}>
                    {message}
                </span>
            </span>

            {unavailable && (
                <button
                    type="button"
                    onClick={retry}
                    className="inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-md border border-rule bg-canvas px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:bg-raised"
                >
                    <RotateCw size={12} aria-hidden="true" />
                    <span>Retry</span>
                </button>
            )}
        </div>
    );
}
