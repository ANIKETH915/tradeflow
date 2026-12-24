import { useEffect, useRef, useState } from 'react';

import { Modal } from './Explain.jsx';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';
import { api } from '../services/api.js';

/** Covers the workspace when a session ends. The page behind keeps its state, so nothing typed is lost. */
export default function SessionLock({ email, onUnlock, onSignOut }) {
    const { ready } = useBackendReadiness();
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const field = useRef(null);
    // An opening dialog focuses its first field, which here is the email address that cannot change.
    useEffect(() => field.current.focus(), []);

    async function submit(event) {
        event.preventDefault();
        if (busy || !ready) return;
        if (!password) {
            setError('Enter your password.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            onUnlock(await api.login({ email, password }));
        } catch (failure) {
            setError(failure.message);
            setBusy(false);
        }
    }

    return (
        <Modal title="Sign in to continue" className="tn-lock" locked closable={false} onClose={() => {}}>
            <p className="mk-hint">Your session ended to keep your account safe. Enter your password and this page will be as you left it.</p>
            <form onSubmit={submit} noValidate>
                <label className="mk-field"><span>Email address</span>
                    <input type="email" autoComplete="username" value={email} readOnly />
                </label>
                <label className="mk-field"><span>Password</span>
                    <input type="password" autoComplete="current-password" ref={field} value={password} disabled={busy} aria-invalid={Boolean(error)}
                        onChange={event => { setPassword(event.target.value); setError(''); }} />
                </label>
                {error && <p className="mk-error" role="alert">{error}</p>}
                {!ready && <p className="mk-hint" role="status">Waiting for TradeFlow to reconnect.</p>}
                <div className="mk-choices">
                    <button type="button" className="ov-button" disabled={busy} onClick={onSignOut}>Sign out</button>
                    <button type="submit" className="ov-button ov-primary" disabled={busy || !ready}>{busy ? 'Signing in…' : 'Continue'}</button>
                </div>
            </form>
        </Modal>
    );
}
