import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, LoaderCircle, Moon, Sun } from 'lucide-react';
import BackendConnection from '../components/BackendConnection.jsx';
import AuthVisualPanel from '../components/AuthVisualPanel.jsx';
import { Notice } from '../components/Feedback.jsx';
import { Wordmark } from '../components/landing/parts.jsx';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';
import { api } from '../services/api.js';
import '../styles/exchange.css';

const encoder = new TextEncoder();
const MIN_LENGTH = 12;
const MAX_BYTES = 72;

/** A labelled input with its error message underneath. */
function Field({ id, label, error, hint, children, ...input }) {
    const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
    return (
        <div className="au-field">
            <label htmlFor={id}>{label}</label>
            <div className="au-input" data-invalid={Boolean(error)}>
                <input id={id} required aria-invalid={Boolean(error)} aria-describedby={describedBy || undefined} {...input} />
                {children}
            </div>
            {error && <p id={`${id}-error`} role="alert" className="au-error">{error}</p>}
            {hint && <div id={`${id}-hint`}>{hint}</div>}
        </div>
    );
}

/** Shows how close a new password is to the length rule, and to the storage limit once that matters. */
function PasswordRule({ length, bytes, blank }) {
    const tooLong = bytes > MAX_BYTES;
    const met = length >= MIN_LENGTH && !blank && !tooLong;
    let text = 'At least 12 characters';
    if (tooLong) text = `Too long: ${bytes} of ${MAX_BYTES} bytes`;
    else if (met && bytes > MAX_BYTES - 12) text = `${bytes} of ${MAX_BYTES} bytes used`;
    return (
        <div className="au-rule" data-state={tooLong ? 'over' : met ? 'met' : 'short'}>
            <span>{text}{met && <Check size="1em" role="img" aria-label="Requirement met" />}</span>
            <span className="au-meter" aria-hidden="true">
                {[3, 6, 9, 12].map(step => <i key={step} data-on={length >= step} />)}
            </span>
        </div>
    );
}

export default function AuthPage({ mode, sessionNotice = '', onMode, onBack, onLogin, theme, toggleTheme }) {
    const { ready: backendReady, status } = useBackendReadiness();
    const register = mode === 'register';
    const isLight = theme === 'light';
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [visible, setVisible] = useState(false);
    const [sending, setSending] = useState(false);
    // A sign-in pressed while the server is still starting is sent as soon as it answers.
    const [waiting, setWaiting] = useState(false);
    const busy = sending || waiting;
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [fieldErrors, setFieldErrors] = useState({});

    const canSubmit = backendReady || (!register && status !== 'unavailable');
    const passwordBytes = encoder.encode(password).length;
    useLayoutEffect(() => {
        window.scrollTo(0, 0);
    }, [mode]);

    const send = useRef(null);
    useEffect(() => { send.current = sendForm; });
    useEffect(() => {
        if (!waiting) return;
        if (backendReady) {
            setWaiting(false);
            send.current();
        } else if (status === 'unavailable') setWaiting(false);
    }, [waiting, backendReady, status]);

    function switchMode(next) {
        setPassword('');
        setVisible(false);
        setError('');
        setMessage('');
        setFieldErrors({});
        onMode(next);
    }

    function clearFieldError(fieldName) {
        if (fieldErrors[fieldName]) {
            setFieldErrors((current) => {
                const updated = { ...current };
                delete updated[fieldName];
                return updated;
            });
        }
    }

    function submit(event) {
        event.preventDefault();
        if (busy || !canSubmit) return;
        setError('');
        setMessage('');

        const nextErrors = {};
        const trimmedEmail = email.trim();
        if (register && !name.trim()) {
            nextErrors.name = 'Please enter your display name.';
        }
        if (!trimmedEmail) {
            nextErrors.email = 'Please enter your email address.';
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 254) {
            nextErrors.email = 'Please enter a valid email address.';
        }
        if (!password) {
            nextErrors.password = 'Please enter your password.';
        } else if (!password.trim()) {
            nextErrors.password = 'Password cannot consist only of spaces.';
        } else if (register && password.length < MIN_LENGTH) {
            nextErrors.password = 'Password must be at least 12 characters.';
        } else if (passwordBytes > MAX_BYTES) {
            nextErrors.password = 'Password must be at most 72 UTF-8 bytes.';
        }

        if (Object.keys(nextErrors).length > 0) {
            setFieldErrors(nextErrors);
            event.currentTarget.elements[Object.keys(nextErrors)[0]].focus();
            return;
        }

        setFieldErrors({});
        if (backendReady) sendForm();
        else setWaiting(true);
    }

    async function sendForm() {
        setSending(true);
        try {
            if (register) {
                await api.register({
                    displayName: name.trim(),
                    email: email.trim(),
                    password,
                });
                try {
                    onLogin(await api.login({ email: email.trim(), password }));
                } catch {
                    // The account may be saved even so, and the reply never says whether an email is already in use.
                    switchMode('login');
                    setMessage('Now sign in with your email address and password.');
                }
            } else {
                onLogin(await api.login({ email: email.trim(), password }));
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setSending(false);
        }
    }

    const field = (key, setValue) => ({
        name: key,
        error: fieldErrors[key],
        disabled: busy,
        onChange: (event) => {
            setValue(event.target.value);
            clearFieldError(key);
        },
    });

    return (
        <div className="au" data-look={theme} data-mode={register ? 'register' : 'login'}>
            <header className="au-bar">
                <button type="button" className="au-home" disabled={busy} onClick={onBack} aria-label="TradeFlow home">
                    <Wordmark />
                </button>
                <button type="button" className="au-back" disabled={busy} onClick={onBack}>
                    <ArrowLeft size="1.125rem" aria-hidden="true" />
                    <span>Back to home</span>
                </button>
                <button type="button" className="au-theme" onClick={toggleTheme}
                    aria-label={isLight ? 'Switch to dark theme' : 'Switch to light theme'}>
                    {isLight ? <Moon key="moon" size="1.1875rem" /> : <Sun key="sun" size="1.1875rem" />}
                </button>
            </header>

            <main className="au-stage">
                <AuthVisualPanel mode={register ? 'register' : 'login'} />

                <section className="au-panel" aria-labelledby="auth-title">
                    <div className="au-panel-top">
                        <span className="au-symbol" aria-hidden="true"><Wordmark /></span>
                        <BackendConnection inline />
                    </div>
                    <div className="au-title" key={mode}>
                        <h1 id="auth-title">{register ? 'Create your account' : 'Welcome back'}</h1>
                        <p>
                            {register
                                ? 'Start practising with ₹1,00,000 in virtual funds.'
                                : 'Sign in to see your portfolio, orders and price alerts.'}
                        </p>
                    </div>

                    <Notice error>{error}</Notice>
                    <Notice>{message || sessionNotice}</Notice>

                    <form onSubmit={submit} noValidate>
                        {register && (
                            <div className="au-reveal">
                                <Field id="auth-display-name" label="Display name" type="text" maxLength={80}
                                    autoComplete="name" enterKeyHint="next" placeholder="Your name"
                                    value={name} {...field('name', setName)} />
                            </div>
                        )}
                        <Field id="auth-email" label="Email address" type="email" maxLength={254} spellCheck={false}
                            autoComplete={register ? 'email' : 'username'} enterKeyHint="next"
                            placeholder="name@example.com" value={email} {...field('email', setEmail)} />
                        <Field id="auth-password" label="Password" type={visible ? 'text' : 'password'}
                            minLength={register ? MIN_LENGTH : 1}
                            autoComplete={register ? 'new-password' : 'current-password'} enterKeyHint="done"
                            placeholder={register ? 'Choose a password' : 'Enter your password'}
                            value={password} {...field('password', setPassword)}
                            hint={register && (
                                <PasswordRule length={password.length} bytes={passwordBytes} blank={!password.trim()} />
                            )}>
                            <button type="button" className="au-eye" disabled={busy} aria-pressed={visible}
                                aria-label={visible ? 'Hide password' : 'Show password'}
                                onClick={() => setVisible((current) => !current)}>
                                {visible ? <EyeOff size="1.125rem" aria-hidden="true" /> : <Eye size="1.125rem" aria-hidden="true" />}
                            </button>
                        </Field>

                        <button type="submit" className="au-submit" data-busy={busy} disabled={busy || !canSubmit}
                            aria-disabled={busy || !canSubmit}>
                            {busy
                                ? (register ? 'Creating account…' : waiting ? 'Waiting for the simulator…' : 'Signing in…')
                                : (register ? 'Create account' : 'Sign in')}
                            {busy
                                ? <LoaderCircle size="1.1875rem" className="spin" aria-hidden="true" />
                                : <ArrowRight size="1.1875rem" aria-hidden="true" />}
                        </button>
                    </form>

                    <p className="au-switch">
                        {register ? 'Already have an account?' : 'New to TradeFlow?'}{' '}
                        <button type="button" disabled={busy} onClick={() => switchMode(register ? 'login' : 'register')}>
                            {register ? 'Sign in' : 'Create account'}
                        </button>
                    </p>
                </section>
            </main>
        </div>
    );
}
