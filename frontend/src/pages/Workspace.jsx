import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import { BottomNav, NavDrawer, TopNav } from '../components/AppNav.jsx';
import BackendConnection from '../components/BackendConnection.jsx';
import ConditionalOrders from '../components/ConditionalOrders.jsx';
import DeskGuide from '../components/DeskGuide.jsx';
import { Empty, Notice, PanelBoundary } from '../components/Feedback.jsx';
import MarketTrade, { MarketSkeleton, MarketTools, NAV_TOOLS, Toast } from '../components/MarketTrade.jsx';
import { connectionState, pages } from '../components/navigation.js';
import { PageSkeleton, useNote } from '../components/PageParts.jsx';
import PersonalOverview, { OverviewSkeleton } from '../components/PersonalOverview.jsx';
import PortfolioView from '../components/PortfolioView.jsx';
import SessionLock from '../components/SessionLock.jsx';
import TradeHistory from '../components/TradeHistory.jsx';
import Watchlist from '../components/Watchlist.jsx';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';
import useMarketOrder from '../hooks/useMarketOrder.js';
import useMarketStream from '../hooks/useMarketStream.js';
import useMedia from '../hooks/useMedia.js';
import useNavigationDrawer from '../hooks/useNavigationDrawer.js';
import { useTradingView, useWatchActions } from '../hooks/useTradingDesk.js';
import useWatchlist from '../hooks/useWatchlist.js';
import { api } from '../services/api.js';
import { unreadAlertCount } from '../services/watchlistApi.js';
import { inr } from '../utils/format.js';
import '../styles/dashboard.css';
import '../styles/market.css';
import '../styles/pages.css';

const PortfolioAnalytics = lazy(() => import('../components/PortfolioAnalytics.jsx'));
const ResearchLab = lazy(() => import('../components/ResearchLab.jsx'));

const HIDE_KEY = 'tradeflow.hideBalances';

/** Price alerts that went off while the workspace was open. The first list only says what was already there. */
function useReachedAlert(alerts) {
    const known = useRef(null);
    const [reached, setReached] = useState(null);
    useEffect(() => {
        if (!alerts) return;
        const unread = alerts.filter(alert => alert.triggeredAt && !alert.acknowledgedAt);
        const fresh = known.current && unread.filter(alert => !known.current.has(alert.id));
        known.current = new Set(unread.map(alert => alert.id));
        if (fresh?.length) setReached(fresh);
    }, [alerts]);
    return [reached, setReached];
}

export default function Workspace({ session, expired, onUnlock, onLogout, theme, toggleTheme, page, onPage }) {
    const { ready, status: readiness } = useBackendReadiness();
    // Nothing is sent once the session has ended; the page keeps what it last loaded.
    const backendReady = ready && !expired;
    const [stocks, setStocks] = useState([]);
    const [portfolio, setPortfolio] = useState(null);
    const [history, setHistory] = useState(null);
    const [symbol, setSymbol] = useState('');
    const [loading, setLoading] = useState(true);
    const [stale, setStale] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const token = session.accessToken;
    const drawer = useNavigationDrawer();
    const [updatedAt, setUpdatedAt] = useState(null);
    const [hideBalances, setHideBalances] = useState(() => {
        try {
            return localStorage.getItem(HIDE_KEY) === 'true';
        } catch {
            return false;
        }
    });
    const [wasConnected, setWasConnected] = useState(false);
    const [tradingView, setTradingView] = useTradingView();
    const roomyNav = useMedia(NAV_TOOLS);
    const [startSide, setStartSide] = useState();
    const [plan, setPlan] = useState(null);
    const orderDesk = useRef(null);
    const reads = useRef(null);
    const fetchLock = useRef(false);
    const queuedRefresh = useRef(false);
    const lastRefreshAtRef = useRef(0);
    const wasReadyRef = useRef(false);
    const hasPortfolioRef = useRef(false);
    const alive = useRef(true);
    const watchlist = useWatchlist(token, stocks, onLogout, backendReady);
    const alerts = watchlist.snapshot?.alerts;
    const [note, notify] = useNote();
    const watch = useWatchActions({ token, watchlist, backendReady, onLogout, notify });
    const [reached, setReached] = useReachedAlert(alerts);
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
            reads.current?.abort();
        };
    }, []);

    const refresh = useCallback(async (automatic = false) => {
        if (!alive.current || !backendReady) return false;
        if (fetchLock.current) {
            if (!automatic) queuedRefresh.current = true;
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
                api.history(token, 0, controller.signal),
            ]);
            if (!alive.current) return false;
            hasPortfolioRef.current = true;
            lastRefreshAtRef.current = Date.now();
            setUpdatedAt(lastRefreshAtRef.current);
            setStocks(quotes);
            setPortfolio(account);
            setHistory(orders);
            setStale(false);
            if (automatic) setError('');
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
                if (queuedRefresh.current) {
                    queuedRefresh.current = false;
                    refresh();
                }
            }
        }
    }, [token, onLogout, backendReady]);

    useEffect(() => {
        if (!backendReady) {
            wasReadyRef.current = false;
            queuedRefresh.current = false;
            reads.current?.abort();
            setLoading(false);
            if (hasPortfolioRef.current) {
                setStale(true);
            }
            return;
        }
        if (!wasReadyRef.current) {
            wasReadyRef.current = true;
            refresh(hasPortfolioRef.current);
        }
    }, [backendReady, refresh]);

    const order = useMarketOrder({
        session, refresh, readLock: fetchLock, stale, backendReady, onLogout, setError, setMessage,
    });
    const { busy, pending, dismissRepriced } = order;
    const streamStatus = useMarketStream(() => {
        if (!busy && Date.now() - lastRefreshAtRef.current > 2000) {
            refresh(true);
        }
    }, { enabled: backendReady });

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        // A confirmation belongs to the page it was made on.
        setMessage('');
    }, [page]);

    useEffect(() => {
        if (streamStatus === 'connected') setWasConnected(true);
    }, [streamStatus]);

    function navigate(next) {
        onPage(next);
        setStartSide(undefined);
        drawer.close();
    }
    function toggleBalances() {
        setHideBalances(!hideBalances);
        try {
            localStorage.setItem(HIDE_KEY, String(!hideBalances));
        } catch {
            // The choice still applies until this page is closed.
        }
    }
    function select(next) {
        if (next !== symbol) dismissRepriced();
        setSymbol(next);
        navigate('market');
    }
    function trade(next, side) {
        select(next);
        setStartSide(side);
    }
    function planOrder(next) {
        setPlan(next);
        navigate('conditional');
    }
    const connection = connectionState(readiness, streamStatus, wasConnected);
    const title = pages.find(p => p[0] === page)?.[1];
    const shared = {
        page, navigate, trader: session.trader, unreadAlerts: unreadAlertCount(alerts ?? []), theme, toggleTheme, busy, onLogout, drawer,
    };
    const refreshButton = (
        <button type="button" className="refresh-account" disabled={loading || busy || !backendReady} onClick={() => refresh()}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} aria-hidden="true" />Refresh
        </button>
    );
    const tools = <>{refreshButton}<DeskGuide page={page} navigate={navigate} /></>;
    const account = {
        token, stocks, updatedAt, backendReady, hideBalances, onToggleBalances: toggleBalances, onNavigate: navigate, onLogout, tools,
    };
    return (
        <div data-view={page} data-theme={theme} className="workspace desk">
            <TopNav {...shared} select={select} stocks={stocks} cash={portfolio?.cashBalance} watch={watch}
                hideBalances={hideBalances} connection={connection}
                tools={page === 'market' && roomyNav && (
                    <MarketTools mode={tradingView.mode} onMode={mode => setTradingView({ mode })} navigate={navigate} />
                )} />
            <NavDrawer {...shared} />
            <div className="workspace-main" inert={drawer.open}>
                <main className="workspace-content">
                    {!portfolio && <div className="page-tools">{tools}</div>}
                    {(page === 'market' || !portfolio) && <h1 className="sr-only">{title}</h1>}
                    <BackendConnection note={portfolio && 'You are seeing the last loaded figures. Trading is paused until the connection returns.'} />
                    {/* Market & Trade shows these beside the order that caused them. */}
                    {(page !== 'market' || !portfolio) && <>{backendReady && <Notice error>{error}</Notice>}<Notice>{message}</Notice></>}
                    {stale && portfolio && backendReady && <Notice error>These figures may be out of date. Trading is paused until Refresh succeeds.</Notice>}
                    {pending?.unavailable && (
                        <Notice error>
                            Your browser’s storage can’t be read, so new market orders are paused. Allow storage for this site, then check Order History.
                        </Notice>
                    )}
                    {pending && !pending.unavailable && !busy && (
                        <div className="co-retry" role="alert">
                            <p>
                                <b>We could not confirm your {pending.side} order for {pending.quantity} {pending.symbol}.</b>{' '}
                                {!order.missing ? 'Check it before you place another.'
                                    : pending.expectedPrice === undefined ? 'No trade was found for it.'
                                        : `No trade has been found yet. Retrying fills only at ${inr(pending.expectedPrice)}.`}
                            </p>
                            <div>
                                <button type="button" className="ov-button" disabled={loading || !backendReady} onClick={order.check}>Check order</button>
                                {order.missing && (
                                    <button type="button" className="ov-button" disabled={loading || stale || !backendReady} onClick={order.retry}>
                                        {pending.expectedPrice === undefined ? 'Clear and review again' : 'Retry same order'}
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                    {!portfolio ? (
                        loading && backendReady ? (
                            page === 'overview' ? <OverviewSkeleton /> : page === 'market' ? <MarketSkeleton /> : <PageSkeleton />
                        ) : (
                            <Empty
                                title="Your account could not be loaded"
                                description={
                                    backendReady
                                        ? 'Use Refresh to try again.'
                                        : 'It will appear as soon as TradeFlow reconnects.'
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
                                    token={token}
                                    alerts={alerts}
                                    updatedAt={updatedAt}
                                    backendReady={backendReady}
                                    hideBalances={hideBalances}
                                    onToggleBalances={toggleBalances}
                                    onNavigate={navigate}
                                    onSelect={select}
                                    onLogout={onLogout}
                                    tools={tools}
                                />
                            )}
                            {page === 'market' && (
                                <MarketTrade
                                    token={token}
                                    stocks={stocks}
                                    symbol={symbol}
                                    portfolio={portfolio}
                                    history={history}
                                    watchlist={watchlist}
                                    order={order}
                                    desk={orderDesk}
                                    view={tradingView}
                                    onView={setTradingView}
                                    updatedAt={updatedAt}
                                    loading={loading}
                                    stale={stale}
                                    backendReady={backendReady}
                                    message={message}
                                    error={error}
                                    onClearMessage={() => setMessage('')}
                                    onClearError={() => setError('')}
                                    onRefresh={() => refresh()}
                                    onQuoteMoved={() => refresh(true)}
                                    onSelect={select}
                                    onNavigate={navigate}
                                    onLogout={onLogout}
                                    startSide={startSide}
                                />
                            )}
                            {page === 'portfolio' && (
                                <PortfolioView {...account} portfolio={portfolio} watchlist={watchlist}
                                    onTrade={trade} onPlan={planOrder} />
                            )}
                            {page === 'analytics' && (
                                <Suspense fallback={<PageSkeleton />}>
                                    <PortfolioAnalytics {...account} />
                                </Suspense>
                            )}
                            {page === 'research' && (
                                <Suspense fallback={<PageSkeleton />}>
                                    <ResearchLab token={token} stocks={stocks} symbol={symbol}
                                        backendReady={backendReady} onLogout={onLogout} tools={tools} />
                                </Suspense>
                            )}
                            {page === 'watchlist' && (
                                <Watchlist token={token} stocks={stocks} state={watchlist} symbol={symbol} view={tradingView} onView={setTradingView}
                                    updatedAt={updatedAt} backendReady={backendReady} onTrade={select} onLogout={onLogout} tools={tools} />
                            )}
                            <ConditionalOrders
                                ref={orderDesk}
                                token={token}
                                stocks={stocks}
                                portfolio={portfolio}
                                visible={page === 'conditional'}
                                tradingPaused={busy || stale || !backendReady || Boolean(pending)}
                                backendReady={backendReady}
                                selectedSymbol={symbol}
                                onRefresh={() => refresh()}
                                onLogout={onLogout}
                                view={tradingView}
                                onView={setTradingView}
                                updatedAt={updatedAt}
                                plan={plan}
                                tools={tools}
                            />
                            {page === 'orders' && (
                                <TradeHistory {...account} history={history} portfolio={portfolio} onSelect={select} onTrade={trade} />
                            )}
                        </PanelBoundary>
                    )}
                </main>
                <footer className="workspace-footer">
                    <span>TradeFlow is for learning. Prices are simulated, no real money is used, and nothing here is investment advice.</span>
                </footer>
            </div>
            <BottomNav page={page} navigate={navigate} drawer={drawer} />
            {note}
            {reached && page !== 'watchlist' && (
                <div className="mk-toasts tn-toasts">
                    <Toast text={reached.length === 1
                        ? `${stocks.find(stock => stock.symbol === reached[0].symbol)?.companyName ?? reached[0].symbol} reached your alert price of ${inr(reached[0].targetPrice)}.`
                        : `${reached.length} of your price alerts went off.`}
                    action={{ label: 'View', run: () => { setReached(null); navigate('watchlist'); } }} onClose={() => setReached(null)} />
                </div>
            )}
            {expired && <SessionLock email={session.trader.email} onUnlock={onUnlock} onSignOut={() => onLogout()} />}
        </div>
    );
}
