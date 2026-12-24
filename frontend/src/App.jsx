import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BackendReadinessProvider } from './context/BackendReadinessContext.jsx';
import { PanelBoundary } from './components/Feedback.jsx';
import { pages } from './components/navigation.js';
import useRoute from './hooks/useRoute.js';
import Landing from './pages/Landing.jsx';
import AuthPage from './pages/AuthPage.jsx';
// The workspace loads later, but its styles stay here so that their order never changes.
import './styles/dashboard.css';
import './styles/market.css';
import './styles/pages.css';

/** Visitors to the landing page don't need the workspace. The sign-in page fetches it ahead of time. */
const loadWorkspace = () => import('./pages/Workspace.jsx');
const Workspace = lazy(loadWorkspace);

const THEME_KEY = 'tradeflow.theme';
const AUTH = { login: 'Sign in', register: 'Create your account' };

function loadTheme() {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved === 'light' || saved === 'dark') {
            return saved;
        }
    } catch {
        // Storage may be unavailable in restricted contexts; fall back to default.
    }
    return 'dark';
}

export default function App() {
    const [theme, setTheme] = useState(loadTheme);
    const [route, go] = useRoute();
    // Bearer JWT remains strictly in React memory; refreshing clears the session intentionally.
    const [session, setSession] = useState(null);
    const [expired, setExpired] = useState(false);

    const pageName = pages.find(([key]) => key === route)?.[1];
    const signingIn = !session && (Boolean(pageName) || Object.hasOwn(AUTH, route));
    const title = session ? pageName : signingIn ? AUTH[route] ?? AUTH.login : null;

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        try {
            localStorage.setItem(THEME_KEY, theme);
        } catch {
            // Ignore storage write failure.
        }
    }, [theme]);

    useEffect(() => {
        document.title = title ? `${title} | TradeFlow` : 'TradeFlow | Practise trading with simulated stocks';
    }, [title]);

    useEffect(() => {
        if (signingIn) loadWorkspace().catch(() => {});
    }, [signingIn]);

    // Signed in, every address without a page of its own is the overview.
    useEffect(() => {
        if (session && !pageName) go('overview', true);
    }, [session, pageName, go]);

    /** A reason means the server ended the session, so the page waits for the password. Without one, the trader signed out. */
    const logout = useCallback((reason = '') => {
        if (reason) {
            setExpired(true);
            return;
        }
        setExpired(false);
        setSession(null);
        go('login', true);
    }, [go]);

    useEffect(() => {
        if (!session) return undefined;
        const timeout = window.setTimeout(() => setExpired(true), Math.max(0, session.deadline - Date.now()));
        return () => window.clearTimeout(timeout);
    }, [session]);

    function login(result) {
        setExpired(false);
        setSession({ ...result, deadline: Date.now() + Number(result.expiresIn) * 1000 });
        go(pageName ? route : 'overview', true);
    }

    const look = { theme, toggleTheme: () => setTheme(t => (t === 'dark' ? 'light' : 'dark')) };

    let content;
    if (session) {
        content = (
            <PanelBoundary message={<>TradeFlow couldn’t finish loading. Check your connection. <button type="button" className="ov-link" onClick={() => window.location.reload()}>Reload the page</button></>}>
                <Suspense fallback={<div role="status" aria-label="Opening your account" />}>
                    <Workspace key={session.trader.id} {...look} session={session} expired={expired} onUnlock={login} onLogout={logout} page={pageName ? route : 'overview'} onPage={go} />
                </Suspense>
            </PanelBoundary>
        );
    } else if (signingIn) {
        content = (
            <AuthPage {...look} mode={route === 'register' ? 'register' : 'login'} onMode={go} onBack={() => go('')} onLogin={login}
                sessionNotice={pageName ? `Sign in to open ${pageName}.` : ''} />
        );
    } else {
        content = <Landing {...look} onAuth={go} />;
    }

    return <BackendReadinessProvider>{content}</BackendReadinessProvider>;
}
