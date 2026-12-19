import { useState } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    Eye,
    EyeOff,
    LoaderCircle,
    Moon,
    Sun,
} from 'lucide-react';
import Brand from '../components/Brand.jsx';
import BackendConnection from '../components/BackendConnection.jsx';
import AuthVisualPanel from '../components/AuthVisualPanel.jsx';
import { Notice } from '../components/Feedback.jsx';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';
import { api } from '../services/api.js';

const encoder = new TextEncoder();

export default function AuthPage({ mode, sessionNotice = '', onMode, onBack, onLogin, theme, toggleTheme }) {
    const { ready: backendReady } = useBackendReadiness();
    const register = mode === 'register';
    const isLight = theme === 'light';
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [fieldErrors, setFieldErrors] = useState({});

    const passwordBytes = encoder.encode(password).length;
    const artSrc = `${import.meta.env.BASE_URL}media/${
        isLight ? 'auth-art-light.jpg' : 'auth-art-dark.jpg'
    }`;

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

    async function submit(event) {
        event.preventDefault();
        if (busy || !backendReady) return;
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
        } else if (register && password.length < 12) {
            nextErrors.password = 'Password must be at least 12 characters.';
        } else if (passwordBytes > 72) {
            nextErrors.password = 'Password must be at most 72 UTF-8 bytes.';
        }

        if (Object.keys(nextErrors).length > 0) {
            setFieldErrors(nextErrors);
            return;
        }

        setFieldErrors({});
        setBusy(true);
        try {
            if (register) {
                await api.register({
                    displayName: name.trim(),
                    email: email.trim(),
                    password,
                });
                switchMode('login');
                setMessage('Account created. Sign in with your email and password.');
            } else {
                const session = await api.login({ email: email.trim(), password });
                setPassword('');
                onLogin(session);
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    }

    const inputSurface =
        'w-full min-h-11 rounded-lg border bg-panel px-3.5 py-2.5 text-sm text-ink shadow-[0_1px_2px_rgba(0,0,0,0.04)] placeholder:text-secondary/65 transition-colors hover:border-secondary/50 focus:outline-none focus:ring-2';

    return (
        <main className="grid min-h-dvh w-full grid-cols-1 bg-canvas p-3 text-ink antialiased sm:p-4 lg:grid-cols-[minmax(0,52fr)_minmax(0,48fr)] lg:gap-4 lg:p-4 xl:p-5">
            <AuthVisualPanel register={register} theme={theme} />

            <section className="flex min-w-0 flex-col justify-between px-2 py-1 sm:px-6 sm:py-3 lg:px-10 xl:px-14">
                {/* Mobile subtle decorative branding strip (prioritizes form immediately below) */}
                <div
                    className={`relative mb-5 overflow-hidden rounded-xl border p-3.5 lg:hidden ${
                        isLight ? 'border-rule bg-[#eaece9]' : 'border-white/10 bg-[#0d131c]'
                    }`}
                >
                    <img
                        src={artSrc}
                        alt=""
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-85"
                    />
                    <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 ${
                            isLight
                                ? 'bg-gradient-to-r from-[#f2f5f2]/95 via-[#f2f5f2]/75 to-transparent'
                                : 'bg-gradient-to-r from-[#090d13]/95 via-[#090d13]/75 to-transparent'
                        }`}
                    />
                    <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <button
                                type="button"
                                className="grid h-9 w-9 place-items-center rounded-lg border border-rule bg-panel/90 text-ink transition-colors hover:bg-raised disabled:opacity-50"
                                aria-label="Back to home"
                                disabled={busy}
                                onClick={onBack}
                            >
                                <ArrowLeft size={16} aria-hidden="true" />
                            </button>
                            <Brand />
                        </div>
                        <button
                            type="button"
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-rule bg-panel/90 text-ink transition-colors hover:bg-raised"
                            aria-label="Toggle theme"
                            onClick={toggleTheme}
                        >
                            {theme === 'dark' ? (
                                <Sun size={17} aria-hidden="true" />
                            ) : (
                                <Moon size={17} aria-hidden="true" />
                            )}
                        </button>
                    </div>
                </div>

                {/* Desktop minimal top bar */}
                <div className="hidden items-center justify-between gap-3 lg:flex">
                    <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-secondary transition-colors hover:bg-raised hover:text-ink disabled:opacity-50"
                        disabled={busy}
                        onClick={onBack}
                    >
                        <ArrowLeft size={15} aria-hidden="true" />
                        <span>Back to home</span>
                    </button>

                    <button
                        type="button"
                        className="grid h-9 w-9 place-items-center rounded-lg border border-rule bg-panel text-secondary transition-colors hover:bg-raised hover:text-ink"
                        aria-label="Toggle theme"
                        onClick={toggleTheme}
                    >
                        {theme === 'dark' ? (
                            <Sun size={17} aria-hidden="true" />
                        ) : (
                            <Moon size={17} aria-hidden="true" />
                        )}
                    </button>
                </div>

                {/* Minimal, balanced authentication form */}
                <div className="mx-auto mb-auto mt-3 w-full max-w-[380px] py-2 sm:py-4 lg:my-auto lg:py-6">
                    <header className="mb-7">
                        <span
                            className="mb-4 block h-0.5 w-7 rounded-full bg-action"
                            aria-hidden="true"
                        />
                        <h1 className="text-[1.75rem] font-semibold tracking-tight text-ink sm:text-[2rem]">
                            {register ? 'Create account' : 'Sign in'}
                        </h1>
                        <p className="mt-2 text-sm leading-relaxed text-secondary">
                            {register
                                ? 'Open a virtual ₹1,00,000 paper account. No real money required.'
                                : 'Welcome back. Enter your email and password to continue.'}
                        </p>
                    </header>

                    <BackendConnection className="mb-5" />

                    {(sessionNotice || error || message) && (
                        <div className="mb-5">
                            <Notice error>{error}</Notice>
                            <Notice>{message || sessionNotice}</Notice>
                        </div>
                    )}

                    <form onSubmit={submit} noValidate className="grid gap-4">
                        {register && (
                            <div className="grid gap-1.5">
                                <label
                                    htmlFor="auth-display-name"
                                    className="text-xs font-medium text-ink"
                                >
                                    Display name
                                </label>
                                <input
                                    id="auth-display-name"
                                    name="name"
                                    type="text"
                                    required
                                    maxLength={80}
                                    autoComplete="name"
                                    enterKeyHint="next"
                                    placeholder="Your display name"
                                    value={name}
                                    onChange={(event) => {
                                        setName(event.target.value);
                                        clearFieldError('name');
                                    }}
                                    disabled={busy}
                                    aria-invalid={Boolean(fieldErrors.name)}
                                    aria-describedby={
                                        fieldErrors.name ? 'auth-name-error' : undefined
                                    }
                                    className={`${inputSurface} ${
                                        fieldErrors.name
                                            ? 'border-[var(--bad)] focus:border-[var(--bad)] focus:ring-[var(--bad)]/20'
                                            : 'border-rule focus:border-action focus:ring-action/20'
                                    }`}
                                />
                                {fieldErrors.name && (
                                    <p
                                        id="auth-name-error"
                                        role="alert"
                                        className="text-xs text-[var(--bad)]"
                                    >
                                        {fieldErrors.name}
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="grid gap-1.5">
                            <label htmlFor="auth-email" className="text-xs font-medium text-ink">
                                Email address
                            </label>
                            <input
                                id="auth-email"
                                name="email"
                                type="email"
                                required
                                maxLength={254}
                                spellCheck={false}
                                autoComplete={register ? 'email' : 'username'}
                                enterKeyHint="next"
                                placeholder="you@example.com"
                                value={email}
                                onChange={(event) => {
                                    setEmail(event.target.value);
                                    clearFieldError('email');
                                }}
                                disabled={busy}
                                aria-invalid={Boolean(fieldErrors.email)}
                                aria-describedby={
                                    fieldErrors.email ? 'auth-email-error' : undefined
                                }
                                className={`${inputSurface} ${
                                    fieldErrors.email
                                        ? 'border-[var(--bad)] focus:border-[var(--bad)] focus:ring-[var(--bad)]/20'
                                        : 'border-rule focus:border-action focus:ring-action/20'
                                }`}
                            />
                            {fieldErrors.email && (
                                <p
                                    id="auth-email-error"
                                    role="alert"
                                    className="text-xs text-[var(--bad)]"
                                >
                                    {fieldErrors.email}
                                </p>
                            )}
                        </div>

                        <div className="grid gap-1.5">
                            <div className="flex items-baseline justify-between gap-2">
                                <label
                                    htmlFor="auth-password"
                                    className="text-xs font-medium text-ink"
                                >
                                    Password
                                </label>
                                {register && (
                                    <span
                                        id="auth-password-hint"
                                        className={`text-[11px] tabular-nums ${
                                            passwordBytes > 72
                                                ? 'font-medium text-[var(--bad)]'
                                                : password.trim().length > 0 && password.length >= 12
                                                  ? 'font-medium text-action'
                                                  : 'text-secondary'
                                        }`}
                                    >
                                        12+ chars · {passwordBytes}/72 bytes
                                    </span>
                                )}
                            </div>

                            <div
                                className={`flex min-h-11 items-center rounded-lg border bg-panel pr-1.5 transition-colors hover:border-secondary/50 focus-within:border-action focus-within:ring-2 focus-within:ring-action/20 ${
                                    fieldErrors.password ? 'border-[var(--bad)]' : 'border-rule'
                                }`}
                            >
                                <input
                                    id="auth-password"
                                    name="password"
                                    type={visible ? 'text' : 'password'}
                                    required
                                    minLength={register ? 12 : 1}
                                    autoComplete={
                                        register ? 'new-password' : 'current-password'
                                    }
                                    enterKeyHint="done"
                                    placeholder={
                                        register ? 'Minimum 12 characters' : 'Enter your password'
                                    }
                                    value={password}
                                    onChange={(event) => {
                                        setPassword(event.target.value);
                                        clearFieldError('password');
                                    }}
                                    disabled={busy}
                                    aria-invalid={Boolean(fieldErrors.password)}
                                    aria-describedby={
                                        [
                                            register ? 'auth-password-hint' : '',
                                            fieldErrors.password ? 'auth-password-error' : '',
                                        ]
                                            .filter(Boolean)
                                            .join(' ') || undefined
                                    }
                                    className="w-full min-w-0 bg-transparent px-3.5 py-2.5 text-sm text-ink placeholder:text-secondary/65 focus:outline-none"
                                />
                                <button
                                    type="button"
                                    className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-secondary transition-colors hover:bg-raised hover:text-ink"
                                    aria-label={visible ? 'Hide password' : 'Show password'}
                                    aria-pressed={visible}
                                    onClick={() => setVisible((current) => !current)}
                                    disabled={busy}
                                >
                                    {visible ? (
                                        <EyeOff size={16} aria-hidden="true" />
                                    ) : (
                                        <Eye size={16} aria-hidden="true" />
                                    )}
                                </button>
                            </div>

                            {fieldErrors.password && (
                                <p
                                    id="auth-password-error"
                                    role="alert"
                                    className="text-xs text-[var(--bad)]"
                                >
                                    {fieldErrors.password}
                                </p>
                            )}
                        </div>

                        <button
                            type="submit"
                            className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-action px-4 py-2.5 text-sm font-semibold text-action-ink shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                            disabled={busy || !backendReady}
                            aria-disabled={busy || !backendReady}
                        >
                            {busy ? (
                                <>
                                    <LoaderCircle size={17} className="spin" aria-hidden="true" />
                                    <span>
                                        {register ? 'Creating account…' : 'Signing in…'}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span>{register ? 'Create account' : 'Sign in'}</span>
                                    <ArrowRight size={16} aria-hidden="true" />
                                </>
                            )}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-sm text-secondary">
                        {register ? 'Already have an account?' : 'New to TradeFlow?'}{' '}
                        <button
                            type="button"
                            className="font-semibold text-action transition-opacity hover:underline disabled:opacity-50"
                            disabled={busy}
                            onClick={() => switchMode(register ? 'login' : 'register')}
                        >
                            {register ? 'Sign in' : 'Create account'}
                        </button>
                    </p>
                </div>

                {/* Subtle single-line footer on mobile; left artwork panel carries the label on desktop */}
                <p className="text-center font-mono text-[10px] uppercase tracking-[0.14em] text-secondary lg:hidden">
                    Educational paper-trading simulation
                </p>
                <div className="hidden h-4 lg:block" aria-hidden="true" />
            </section>
        </main>
    );
}
