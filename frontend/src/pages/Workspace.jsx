import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    Activity,
    LayoutDashboard,
    ChartCandlestick,
    Wallet,
    ListOrdered,
    LogOut,
    RefreshCw,
    Sun,
    Moon,
    CircleUserRound,
    Menu,
    X,
    ArrowUpRight,
    Bell,
    ClipboardList,
    ChartNoAxesCombined,
    FlaskConical,
} from 'lucide-react';
import Brand from '../components/Brand.jsx';
import BackendConnection from '../components/BackendConnection.jsx';
import PersonalOverview from '../components/PersonalOverview.jsx';
import MarketWatch from '../components/MarketWatch.jsx';
import PriceHistory from '../components/PriceHistory.jsx';
import PortfolioView from '../components/PortfolioView.jsx';
import OrderTicket from '../components/OrderTicket.jsx';
import PositionPanel from '../components/PositionPanel.jsx';
import TradeHistory from '../components/TradeHistory.jsx';
import { Empty, Loading, Notice, PanelBoundary } from '../components/Feedback.jsx';
import { api } from '../services/api.js';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';
import useNavigationDrawer from '../hooks/useNavigationDrawer.js';
import useMarketOrder from '../hooks/useMarketOrder.js';
import useMarketStream from '../hooks/useMarketStream.js';
import useWatchlist from '../hooks/useWatchlist.js';
import Watchlist from '../components/Watchlist.jsx';
import ConditionalOrders from '../components/ConditionalOrders.jsx';
import { unreadAlertCount } from '../services/watchlistApi.js';
const PortfolioAnalytics = lazy(() => import('../components/PortfolioAnalytics.jsx'));
const ResearchLab = lazy(() => import('../components/ResearchLab.jsx'));

const pages = [
    ['overview', 'Overview', LayoutDashboard],
    ['market', 'Market & trade', ChartCandlestick],
    ['watchlist', 'Watchlist & alerts', Bell],
    ['portfolio', 'Portfolio', Wallet],
    ['analytics', 'Performance', ChartNoAxesCombined],
    ['research', 'Strategy lab', FlaskConical],
    ['conditional', 'Conditional orders', ClipboardList],
    ['orders', 'Order history', ListOrdered],
];
export default function Workspace({ session, onLogout, theme, toggleTheme }) {
    const { ready: backendReady } = useBackendReadiness();
    const [page, setPage] = useState('overview');
    const [stocks, setStocks] = useState([]);
    const [portfolio, setPortfolio] = useState(null);
    const [history, setHistory] = useState(null);
    const [symbol, setSymbol] = useState('');
    const [loading, setLoading] = useState(true);
    const [stale, setStale] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const token = session.accessToken;
    const navigation = useNavigationDrawer(token);
    const { open: sidebarOpen, setOpen: setSidebarOpen, toggle: toggleSidebar } = navigation;
    const reads = useRef(null);
    const fetchLock = useRef(false);
    const queuedRefresh = useRef(null);
    const historyPageRef = useRef(0);
    const lastRefreshAtRef = useRef(0);
    const wasReadyRef = useRef(false);
    const hasPortfolioRef = useRef(false);
    const alive = useRef(true);
    const watchlist = useWatchlist(token, stocks, onLogout, backendReady);
    const unreadAlerts = unreadAlertCount(watchlist.snapshot?.alerts ?? []);
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
            reads.current?.abort();
        };
    }, []);

    const refresh = useCallback(async (historyPage = historyPageRef.current, automatic = false) => {
        if (!alive.current || !backendReady) return false;
        if (fetchLock.current) {
            if (!automatic) {
                queuedRefresh.current = { historyPage };
            }
            return false;
        }
        const controller = new AbortController();
        reads.current = controller;
        fetchLock.current = true;
        if (!automatic) setLoading(true);
        if (!automatic) setError('');
        try {
            const [quotes, account, orders] = await Promise.all([
                api.market(controller.signal),
                api.portfolio(token, controller.signal),
                api.history(token, historyPage, controller.signal),
            ]);
            if (!alive.current) return false;
            let resolvedOrders = orders;
            let resolvedPage = historyPage;
            if (orders.totalPages > 0 && historyPage >= orders.totalPages) {
                resolvedPage = orders.totalPages - 1;
                resolvedOrders = await api.history(token, resolvedPage, controller.signal);
                if (!alive.current) return false;
            }
            hasPortfolioRef.current = true;
            lastRefreshAtRef.current = Date.now();
            setStocks(quotes);
            setPortfolio(account);
            setHistory(resolvedOrders);
            setStale(false);
            if (automatic) setError('');
            historyPageRef.current = resolvedPage;
            setSymbol(old => quotes.some(stock => stock.symbol === old)
                ? old : (quotes[0]?.symbol ?? ''));
            return true;
        } catch (failure) {
            controller.abort();
            if (alive.current) {
                setStale(true);
                if (failure.status === 401) onLogout('Your session expired. Please sign in again.');
                else if (!automatic) setError(failure.message);
            }
            return false;
        } finally {
            fetchLock.current = false;
            if (alive.current) {
                setLoading(false);
                const pendingReq = queuedRefresh.current;
                if (pendingReq) {
                    queuedRefresh.current = null;
                    refresh(pendingReq.historyPage, false);
                }
            }
        }
    }, [token, onLogout, backendReady]);

    useEffect(() => {
        if (!backendReady) {
            wasReadyRef.current = false;
            queuedRefresh.current = null;
            reads.current?.abort();
            setLoading(false);
            if (hasPortfolioRef.current) {
                setStale(true);
            }
            return;
        }
        if (!wasReadyRef.current) {
            wasReadyRef.current = true;
            refresh(historyPageRef.current, hasPortfolioRef.current);
        }
    }, [backendReady, refresh]);

    const order = useMarketOrder({
        session, refresh, readLock: fetchLock, stale, backendReady, onLogout, setError, setMessage,
    });
    const { busy, pending, execute } = order;
    const streamStatus = useMarketStream(() => {
        if (!busy && Date.now() - lastRefreshAtRef.current > 2000) {
            refresh(historyPageRef.current, true);
        }
    }, { enabled: backendReady });

    function navigate(next) {
        setPage(next);
        if (navigation.narrow) setSidebarOpen(false);
    }
    function select(next) {
        setSymbol(next);
        navigate('market');
    }
    const selected = stocks.find(s => s.symbol === symbol);
    const title = pages.find(p => p[0] === page)?.[1];
    return (
        <div
            className={`workspace min-h-screen bg-canvas text-ink ${
                sidebarOpen
                    ? 'min-[721px]:grid min-[721px]:grid-cols-[204px_minmax(0,1fr)] min-[1151px]:grid-cols-[220px_minmax(0,1fr)]'
                    : 'flex flex-col'
            }`}
        >
            <aside
                id="workspace-navigation"
                ref={navigation.drawer}
                hidden={!sidebarOpen}
                inert={!sidebarOpen}
                className={`sidebar bg-rail min-w-0 border-r border-rule px-3 py-4 ${
                    sidebarOpen ? 'mobile-open flex flex-col' : 'hidden'
                }`}
            >
                <div className="sidebar-top flex items-center justify-between px-1 pb-6">
                    <Brand />
                    <button
                        type="button"
                        ref={navigation.closeButton}
                        className="icon-button inline-flex min-[721px]:hidden"
                        aria-label="Close menu"
                        onClick={() => setSidebarOpen(false)}
                    >
                        <X size={20} aria-hidden="true" />
                    </button>
                </div>
                <div className="sidebar-label px-2 pb-3 text-[11px] uppercase tracking-widest text-secondary">WORKSPACE</div>
                <nav aria-label="Workspace navigation">
                    {pages.map(([key, label, Icon]) => (
                        <button
                            key={key}
                            type="button"
                            className={`nav-item min-h-10 rounded-md text-[13px] font-medium hover:bg-raised ${page === key ? 'current' : ''}`}
                            aria-current={page === key ? 'page' : undefined}
                            aria-label={
                                key === 'watchlist' && unreadAlerts > 0
                                    ? `${label} (${unreadAlerts} unread)`
                                    : undefined
                            }
                            onClick={() => navigate(key)}
                        >
                            <Icon size={19} aria-hidden="true" />
                            <span>{label}</span>
                            {key === 'watchlist' && unreadAlerts > 0 && (
                                <span className="watchlist-unread-count" aria-hidden="true">
                                    {unreadAlerts}
                                </span>
                            )}
                        </button>
                    ))}
                </nav>
                <div className="sidebar-bottom mt-auto grid gap-3 pt-6">
                    <div className="paper-box rounded-md border border-rule bg-panel p-3">
                        <span className="status-dot" aria-hidden="true" /> PAPER ACCOUNT<p>INR · Virtual funds only</p>
                    </div>
                    <div className="profile flex min-w-0 items-center gap-2 border-t border-rule pt-3">
                        <CircleUserRound size={26} aria-hidden="true" />
                        <span>
                            <strong>{session.trader.displayName}</strong>
                            <small>{session.trader.email}</small>
                        </span>
                    </div>
                    <button
                        type="button"
                        className="nav-item min-h-10 rounded-md text-[13px] font-medium hover:bg-raised"
                        disabled={busy}
                        onClick={() => onLogout()}
                    >
                        <LogOut size={18} aria-hidden="true" /> Sign out
                    </button>
                </div>
            </aside>
            {navigation.narrow && sidebarOpen && (
                <button
                    type="button"
                    tabIndex={-1}
                    className="mobile-overlay"
                    aria-label="Close menu"
                    onClick={() => setSidebarOpen(false)}
                />
            )}
            <div className="workspace-main flex min-w-0 flex-1 flex-col" inert={navigation.narrow && sidebarOpen}>
                <header className="topbar flex h-12 items-center justify-between gap-2 border-b border-rule bg-rail
                    px-3 min-[721px]:px-4 xl:px-5">
                    <div className="topbar-left flex min-w-0 items-center gap-2.5">
                        <button
                            type="button"
                            className="icon-button inline-flex shrink-0 items-center justify-center"
                            ref={navigation.trigger}
                            aria-controls="workspace-navigation"
                            aria-expanded={sidebarOpen}
                            aria-label={sidebarOpen ? 'Close menu' : 'Open menu'}
                            onClick={toggleSidebar}
                        >
                            <Menu size={20} aria-hidden="true" />
                        </button>
                        {!sidebarOpen && (
                            <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold tracking-tight text-ink">
                                <span
                                    className="grid h-6 w-6 place-items-center rounded bg-action text-action-ink"
                                    aria-hidden="true"
                                >
                                    <Activity size={14} strokeWidth={2.5} />
                                </span>
                                <span>
                                    trade<span className="text-action">flow</span>
                                </span>
                            </span>
                        )}
                        <span className="breadcrumb">
                            Workspace <span>/</span> {title}
                        </span>
                    </div>
                    <div className="topbar-actions flex min-w-0 items-center gap-2">
                        <span
                            className="mode-tag"
                            role="status"
                            title="Simulated quotes; REST refresh is retained as a recovery path."
                        >
                            <span className="status-dot" aria-hidden="true" /> SIM · {streamStatus === 'connected'
                                ? 'SOCKET'
                                : streamStatus === 'connecting' ? 'CONNECTING' : 'POLLING'}
                        </span>
                        <button
                            type="button"
                            className="icon-button"
                            aria-label="Toggle theme"
                            onClick={toggleTheme}
                        >
                            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
                        </button>
                        <button
                            type="button"
                            className="outline-button refresh min-h-9 rounded-md border border-rule px-3
                                py-2 text-xs font-medium hover:bg-raised disabled:opacity-50"
                            aria-label="Refresh account"
                            disabled={loading || busy || !backendReady}
                            onClick={() => refresh()}
                        >
                            <RefreshCw size={16} className={loading ? 'spin' : ''} aria-hidden="true" />
                            <span>Refresh</span>
                        </button>
                    </div>
                </header>
                <main
                    className={`workspace-content mx-auto min-w-0 w-full flex-1 ${
                        page === 'market'
                            ? 'max-w-[1920px] px-3 pb-3 pt-2.5 min-[721px]:px-4 xl:px-5'
                            : 'max-w-[1680px] px-4 pb-9 pt-5 min-[721px]:px-5 xl:px-7'
                    }`}
                >
                    {page === 'market' ? (
                        <h1 className="mb-2 text-base font-semibold tracking-tight text-ink min-[721px]:sr-only">
                            {title}
                        </h1>
                    ) : page === 'overview' ||
                      page === 'portfolio' ||
                      page === 'analytics' ||
                      page === 'research' ||
                      page === 'conditional' ||
                      page === 'orders' ? null : page === 'watchlist' ? (
                        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                            <h1 className="text-xl font-semibold tracking-tight text-ink">
                                {title}
                            </h1>
                            <p className="text-xs text-secondary">
                                Save favorite instruments and monitor simulated price targets.
                            </p>
                        </div>
                    ) : (
                        <div className="page-heading mb-6 flex flex-col items-start gap-3 min-[721px]:flex-row
                            min-[721px]:items-center min-[721px]:justify-between">
                            <div>
                                <div className="eyebrow">TRADEFLOW / {title.toUpperCase()}</div>
                                <h1>{title}</h1>
                            </div>
                        </div>
                    )}
                    <BackendConnection hideWhenReady className="mb-3" />
                    <Notice error>{error}</Notice>
                    <Notice>{message}</Notice>
                    {stale && portfolio && (
                        <Notice error>
                            {backendReady
                                ? 'Account data is stale. Trading is paused until Refresh succeeds.'
                                : 'Showing last loaded data. Trading is paused until connection returns.'}
                        </Notice>
                    )}
                    {pending?.unavailable && (
                        <Notice error>
                            Cannot read saved orders. Restore browser storage and check your history.
                        </Notice>
                    )}
                    {pending && !pending.unavailable && !busy && (
                        <div className="conditional-recovery flex flex-wrap items-center gap-3 rounded-lg border
                            border-rule bg-panel px-4 py-3" role="alert">
                            <span>
                                Unverified {pending.side} order of {pending.quantity} {pending.symbol}.
                                {' '}Check the receipt before placing another order.
                                {order.missing && ' No receipt yet. Retrying may fill at the current price.'}
                            </span>
                            <button
                                type="button"
                                className="outline-button min-h-9 rounded-md border border-rule px-3 py-2
                                    text-xs font-medium hover:bg-raised disabled:opacity-50"
                                disabled={loading || !backendReady}
                                onClick={order.check}
                            >
                                Check receipt
                            </button>
                            {order.missing && (
                                <button
                                    type="button"
                                    className="outline-button min-h-9 rounded-md border border-rule px-3
                                        py-2 text-xs font-medium hover:bg-raised disabled:opacity-50"
                                    disabled={loading || stale || !backendReady}
                                    onClick={order.retry}
                                >
                                    Retry same order
                                </button>
                            )}
                        </div>
                    )}
                    {page !== 'watchlist' && unreadAlerts > 0 && (
                        <div className="watchlist-banner mb-4 flex flex-wrap items-center justify-between gap-2
                            rounded-lg border border-rule bg-panel px-4 py-3" role="status">
                            <span>
                                {unreadAlerts} unread price {unreadAlerts === 1 ? 'alert' : 'alerts'}.
                            </span>
                            <button
                                type="button"
                                className="text-button gap-1.5 text-sm font-medium text-action hover:underline"
                                onClick={() => navigate('watchlist')}
                            >
                                View alerts <ArrowUpRight size={16} aria-hidden="true" />
                            </button>
                        </div>
                    )}
                    {!portfolio ? (
                        loading && backendReady ? (
                            <Loading label="Connecting to your trading account…" />
                        ) : (
                            <Empty
                                title="Account unavailable"
                                description={
                                    backendReady
                                        ? 'Use Refresh to reconnect.'
                                        : 'Waiting for connection to load your account.'
                                }
                            />
                        )
                    ) : (
                        <PanelBoundary snapshot={portfolio}>
                            {page === 'overview' && (
                                <PersonalOverview
                                    traderName={session.trader.displayName}
                                    portfolio={portfolio}
                                    stocks={stocks}
                                    history={history}
                                    symbol={symbol}
                                    unreadAlerts={unreadAlerts}
                                    watchlistCount={watchlist.snapshot?.items?.length ?? 0}
                                    onNavigate={navigate}
                                    onSelect={select}
                                />
                            )}
                            {page === 'market' && (
                                <div className="grid min-w-0 grid-cols-1 gap-3
                                    min-[900px]:grid-cols-[minmax(0,1.45fr)_minmax(268px,1fr)]
                                    min-[1180px]:grid-cols-[minmax(204px,18fr)_minmax(0,58fr)_minmax(272px,24fr)]
                                    min-[1180px]:gap-0 min-[1180px]:divide-x min-[1180px]:divide-rule
                                    min-[1180px]:overflow-hidden min-[1180px]:rounded-lg
                                    min-[1180px]:border min-[1180px]:border-rule min-[1180px]:bg-panel">
                                    <div className="min-w-0 min-[900px]:col-span-full min-[1180px]:col-span-1">
                                        <MarketWatch stocks={stocks} selected={symbol} onSelect={select} />
                                    </div>

                                    <div className="min-w-0">
                                        <PriceHistory stock={selected} backendReady={backendReady} />
                                    </div>

                                    <div className="grid min-w-0 grid-cols-1 content-start gap-3
                                        min-[640px]:grid-cols-2 min-[900px]:grid-cols-1
                                        min-[1180px]:gap-0 min-[1180px]:divide-y min-[1180px]:divide-rule">
                                        <section className="panel min-w-0 overflow-hidden rounded-lg border
                                            border-rule bg-panel min-[1180px]:rounded-none min-[1180px]:border-0">
                                            <div className="flex min-h-[58px] items-center justify-between gap-2
                                                border-b border-rule px-3.5 py-2">
                                                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink">
                                                    Order ticket
                                                </h2>
                                                <span className="mode-tag">PAPER</span>
                                            </div>

                                            {selected ? (
                                                <OrderTicket
                                                    key={selected.symbol}
                                                    stock={selected}
                                                    portfolio={portfolio}
                                                    busy={busy || loading}
                                                    uncertain={stale || !backendReady || Boolean(pending)}
                                                    onTrade={execute}
                                                />
                                            ) : (
                                                <Empty
                                                    title="Select a stock"
                                                    description="Choose a symbol from Market watch."
                                                />
                                            )}
                                        </section>

                                        <PositionPanel
                                            stock={selected}
                                            portfolio={portfolio}
                                            onNavigateConditional={() => navigate('conditional')}
                                        />
                                    </div>
                                </div>
                            )}
                            {page === 'portfolio' && (
                                <PortfolioView
                                    portfolio={portfolio}
                                    onSelect={select}
                                    onNavigate={navigate}
                                />
                            )}
                            {page === 'analytics' && (
                                <Suspense fallback={<Loading label="Loading performance…" />}>
                                    <PortfolioAnalytics token={token} portfolio={portfolio}
                                        backendReady={backendReady} onLogout={onLogout} />
                                </Suspense>
                            )}
                            {page === 'research' && (
                                <Suspense fallback={<Loading label="Loading strategy lab…" />}>
                                    <ResearchLab token={token} stocks={stocks}
                                        backendReady={backendReady} onLogout={onLogout} />
                                </Suspense>
                            )}
                            {page === 'watchlist' && (
                                <Watchlist
                                    token={token}
                                    stocks={stocks}
                                    state={watchlist}
                                    backendReady={backendReady}
                                    onSelect={select}
                                    onLogout={onLogout}
                                />
                            )}
                            <ConditionalOrders
                                token={token}
                                stocks={stocks}
                                portfolio={portfolio}
                                visible={page === 'conditional'}
                                tradingPaused={busy || stale || !backendReady || Boolean(pending)}
                                backendReady={backendReady}
                                selectedSymbol={symbol}
                                onRefresh={refresh}
                                onLogout={onLogout}
                            />
                            {page === 'orders' && (
                                <TradeHistory
                                    history={history}
                                    stocks={stocks}
                                    busy={loading || busy || !backendReady}
                                    onPage={p => refresh(p)}
                                    onRefresh={() => refresh(history?.page ?? 0)}
                                />
                            )}
                        </PanelBoundary>
                    )}
                </main>
                <footer className="workspace-footer flex flex-wrap justify-between gap-3 border-t border-rule px-4
                    py-4 text-xs text-secondary">
                    TRADEFLOW / MARKET LAB <span>Simulated prices · Educational use only</span>
                </footer>
            </div>
        </div>
    );
}
