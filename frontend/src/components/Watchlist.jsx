import { useEffect, useRef, useState } from 'react';
import { ArrowUpDown, Bell, BellPlus, Check, Plus, Search, Star, Trash2 } from 'lucide-react';

import AlertTarget from './AlertTarget.jsx';
import { Notice } from './Feedback.jsx';
import { Modal } from './Explain.jsx';
import StockMark from './landing/StockMark.jsx';
import { Price, Spark } from './overview/Markets.jsx';
import { PageHead, Segment, useNote } from './PageParts.jsx';
import PriceHistory from './PriceHistory.jsx';
import StockHeader from './StockHeader.jsx';
import useMedia from '../hooks/useMedia.js';
import { dayMove, useRecentPrices } from '../hooks/useOverview.js';
import { RANGES, useChartHistory, useWatchActions } from '../hooks/useTradingDesk.js';
import { normalizeAlertTarget, unreadAlertCount } from '../services/watchlistApi.js';
import { movementOf } from '../utils/chartView.js';
import { dateTime, inr, pct, signedMoney, tone } from '../utils/format.js';
import { distanceTo } from '../utils/priceLevels.js';

const amountOf = stock => dayMove(stock)?.percent ?? 0;
const SORTS = {
    name: ['Name, A to Z', (a, b) => a.companyName.localeCompare(b.companyName)],
    price: ['Highest price', (a, b) => b.price - a.price],
    rise: ['Biggest rise', (a, b) => amountOf(b) - amountOf(a)],
    fall: ['Biggest fall', (a, b) => amountOf(a) - amountOf(b)],
};

function StockRow({ stock, prices, alerts, selected, disabled, onSelect, onToggle }) {
    const move = dayMove(stock);
    return (
        <li data-selected={selected || undefined}>
            <button type="button" className="mk-stock" aria-pressed={selected} onClick={() => onSelect(stock.symbol)}>
                <StockMark symbol={stock.symbol} />
                <span className="ov-company"><b>{stock.companyName}</b><small>{stock.symbol}{alerts > 0 && <em><Bell aria-hidden="true" />{alerts}<span className="sr-only"> active {alerts === 1 ? 'alert' : 'alerts'}</span></em>}</small></span>
                <Spark prices={prices} />
                <span className="mk-stock-price"><Price value={stock.price} />
                    <small className={tone(move?.amount)}>{move ? `${signedMoney(move.amount)} (${pct(move.percent)})` : 'No history yet'}</small></span>
            </button>
            <button type="button" className="mk-star" aria-pressed="true" disabled={disabled} title="Remove from watchlist" aria-label={`Remove ${stock.companyName} from watchlist`} onClick={() => onToggle(stock)}><Star aria-hidden="true" /></button>
        </li>
    );
}

/** Every simulated stock, each with one button that saves or removes it. */
function StockPicker({ stocks, watch, onPick }) {
    return (
        <ul className="wl-pick">
            {stocks.map(stock => {
                const saved = watch.has(stock.symbol);
                return (
                    <li key={stock.symbol}>
                        <StockMark symbol={stock.symbol} />
                        <span className="ov-company"><b>{stock.companyName}</b><small>{stock.symbol} · {inr(stock.price)}</small></span>
                        <button type="button" className="mk-tool" aria-pressed={saved} disabled={watch.disabled} aria-label={saved ? `Remove ${stock.companyName}` : `Add ${stock.companyName}`}
                            onClick={() => { watch.toggle(stock); if (!saved) onPick(stock.symbol); }}>{saved ? <><Check aria-hidden="true" />Saved</> : <><Plus aria-hidden="true" />Add</>}</button>
                    </li>
                );
            })}
        </ul>
    );
}

function AddStock({ stocks, watch, onPick, onClose }) {
    const [query, setQuery] = useState('');
    const term = query.trim().toLowerCase();
    const found = stocks.filter(stock => `${stock.symbol} ${stock.companyName}`.toLowerCase().includes(term));
    return (
        <Modal title="Add a stock" className="pg-sheet" onClose={onClose}>
            <div className="mk-find wl-find"><label><Search aria-hidden="true" /><input type="search" aria-label="Search all stocks" placeholder="Search by name or symbol" value={query} onChange={event => setQuery(event.target.value)} /></label></div>
            {found.length ? <StockPicker stocks={found} watch={watch} onPick={onPick} /> : <p className="mk-empty">No stock matches your search.</p>}
        </Modal>
    );
}

function AlertCentre({ watch, stocks, selectedId, onPick }) {
    const [tab, setTab] = useState('active');
    const active = watch.alerts.filter(alert => !alert.triggeredAt);
    const reached = watch.alerts.filter(alert => alert.triggeredAt).sort((a, b) => Date.parse(b.triggeredAt) - Date.parse(a.triggeredAt));
    const unread = unreadAlertCount(watch.alerts);
    const stockOf = alert => stocks.find(stock => stock.symbol === alert.symbol);
    const away = alert => {
        const stock = stockOf(alert);
        return stock ? distanceTo(stock.price, alert.targetPrice, alert.direction === 'ABOVE') : null;
    };
    const rows = tab === 'active' ? active.map(alert => [alert, away(alert)]).sort((a, b) => Math.abs(a[1]?.percent ?? 1e9) - Math.abs(b[1]?.percent ?? 1e9)) : reached.map(alert => [alert]);
    return (
        <section className="mk-card pg-card wl-alerts" aria-labelledby="wl-alerts">
            <header className="mk-panel-title">
                <h2 id="wl-alerts">Alert centre{unread > 0 && <mark>{unread} new</mark>}</h2>
                <Segment label="Alerts to show" value={tab} onChange={setTab} options={[['active', `Active (${active.length})`], ['reached', `Reached (${reached.length})`]]} />
            </header>
            {!watch.ready ? <p className="mk-empty">{watch.error || 'Loading your price alerts…'}</p> : !rows.length ? (
                <div className="pg-blank"><Bell aria-hidden="true" /><p>{tab === 'active' ? 'No alerts are waiting. Pick a stock and set a target to hear when its price gets there.' : 'Alerts move here once their target is reached.'}</p></div>
            ) : (
                <ul>
                    {rows.map(([alert, distance]) => {
                        const name = stockOf(alert)?.companyName ?? alert.symbol;
                        const fresh = Boolean(alert.triggeredAt) && !alert.acknowledgedAt;
                        return (
                            <li key={alert.id} data-selected={alert.id === selectedId || undefined} data-new={fresh || undefined}>
                                <button type="button" className="wl-alert" onClick={() => onPick(alert)} aria-label={`Show ${name} alert at ${inr(alert.targetPrice)}`}>
                                    <StockMark symbol={alert.symbol} />
                                    <span className="ov-company"><b>{name}</b><small>{alert.direction === 'ABOVE' ? 'At or above' : 'At or below'} {inr(alert.targetPrice)}</small></span>
                                    <span className="wl-away">
                                        {alert.triggeredAt ? <><b>{inr(alert.triggeredPrice)}</b><small>{dateTime(alert.triggeredAt)}</small></>
                                            : distance && <><b>{distance.met ? 'Checking' : `${inr(Math.abs(distance.amount))} to go`}</b><small>{pct(distance.percent)}, now {inr(stockOf(alert).price)}</small></>}
                                    </span>
                                </button>
                                {fresh && <button type="button" className="mk-star" title="Mark as read" aria-label={`Mark ${name} alert as read`} disabled={watch.disabled} onClick={() => watch.readAlert(alert.id)}><Check aria-hidden="true" /></button>}
                                <button type="button" className="mk-star" title="Remove alert" aria-label={`Remove ${name} alert`} disabled={watch.disabled} onClick={() => watch.removeAlert(alert.id)}><Trash2 aria-hidden="true" /></button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}

export default function Watchlist({ token, stocks, state, symbol, view, onView, updatedAt, backendReady, onTrade, onLogout, tools }) {
    const [toast, notify] = useNote();
    const watch = useWatchActions({ token, watchlist: state, backendReady, onLogout, notify });
    const recent = useRecentPrices(stocks, backendReady);
    const wide = useMedia('(min-width: 900px)');
    const [chosen, setChosen] = useState('');
    const [draft, setDraft] = useState(null);
    const [dialog, setDialog] = useState(null);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [sort, setSort] = useState('name');
    const main = useRef(null);

    const saved = stocks.filter(stock => watch.has(stock.symbol));
    const stock = stocks.find(item => item.symbol === chosen) ?? saved.find(item => item.symbol === symbol) ?? saved[0]
        ?? stocks.find(item => item.symbol === symbol) ?? stocks[0];
    const simple = { ...view, mode: 'simple' };
    const range = RANGES.find(item => item.key === view.range);
    const chart = useChartHistory({ symbol: stock?.symbol, range: view.range, interval: view.interval, updatedAt, backendReady });

    useEffect(() => {
        if (dialog === 'alert' && wide) setDialog(null);
    }, [dialog, wide]);

    if (!stock) return <p className="mk-empty">Stock prices are unavailable right now. Use Refresh to try again.</p>;

    const active = watch.alerts.filter(alert => !alert.triggeredAt);
    const own = active.filter(alert => alert.symbol === stock.symbol).sort((a, b) => Math.abs(a.targetPrice - stock.price) - Math.abs(b.targetPrice - stock.price));
    const blank = { symbol: stock.symbol, id: null, direction: 'ABOVE', target: '' };
    const fromAlert = alert => ({ symbol: alert.symbol, id: alert.id, direction: alert.direction, target: Number(alert.targetPrice).toFixed(2) });
    const current = draft?.symbol === stock.symbol && (draft.id === null || own.some(alert => alert.id === draft.id)) ? draft : own[0] ? fromAlert(own[0]) : blank;
    const target = Number(normalizeAlertTarget(current.target));
    const levels = [
        ...own.filter(alert => alert.id !== current.id).map(alert => ({ key: alert.id, label: 'Alert', price: Number(alert.targetPrice), tone: 'alert' })),
        ...(target > 0 ? [{
            key: 'draft', label: current.id ? 'Alert target' : 'New alert', price: target, tone: 'alert',
            onMove: next => setDraft({ ...current, target: next, direction: Number(next) >= stock.price ? 'ABOVE' : 'BELOW' }),
        }] : []),
    ];

    const term = query.trim().toLowerCase();
    const rows = saved.filter(item => `${item.symbol} ${item.companyName}`.toLowerCase().includes(term))
        .filter(item => filter === 'all' || (filter === 'up' ? amountOf(item) > 0 : amountOf(item) < 0)).sort(SORTS[sort][1]);
    const counts = [saved.length, saved.filter(item => amountOf(item) > 0).length, saved.filter(item => amountOf(item) < 0).length];

    function pick(next, scroll = true) {
        setChosen(next);
        if (scroll && !wide) requestAnimationFrame(() => main.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    }
    function openTarget(next = blank) {
        setDraft(next);
        if (wide) requestAnimationFrame(() => document.getElementById('wl-target')?.focus());
        else setDialog('alert');
    }
    const targetPanel = props => <AlertTarget key={`${stock.symbol}:${current.id}`} {...{ stock, watch }} draft={current} saved={own.find(alert => alert.id === current.id)} onDraft={setDraft}
        onNew={() => openTarget()} onSaved={next => { setDraft(next); setDialog(null); }} {...props} />;

    return (
        <div className="mk pg">
            <PageHead title="Watchlist & Alerts" text="Follow the stocks you care about and hear when they reach your price." tools={tools}>
                <button type="button" className="ov-button" disabled={!watch.ready} onClick={() => setDialog('add')}><Plus aria-hidden="true" />Add stock</button>
                <button type="button" className="ov-button ov-primary" disabled={!watch.ready} onClick={() => openTarget()}><BellPlus aria-hidden="true" />Set price alert</button>
            </PageHead>
            <Notice error>{state.error}</Notice>
            <div className="wl-layout">
                <section className="mk-card mk-watch wl-list" aria-labelledby="wl-list">
                    <header className="mk-panel-title"><div><h2 id="wl-list">My watchlist <span>{watch.ready ? saved.length : ''}</span></h2><p>Change over the past 24 hours</p></div></header>
                    {!watch.ready ? <div className={watch.error ? 'mk-empty' : 'ov-bone wl-bone'} role="status">{watch.error ? 'Your watchlist could not be loaded. Use Refresh to try again.' : <span className="sr-only">Loading your watchlist</span>}</div>
                        : !saved.length ? (
                            <div className="wl-start"><p>Save a stock to keep its price, trend and alerts in one place.</p><StockPicker stocks={stocks} watch={watch} onPick={next => pick(next, false)} /></div>
                        ) : (
                            <>
                                <div className="mk-find">
                                    <label><Search aria-hidden="true" /><input type="search" aria-label="Search your watchlist" placeholder="Name or symbol" value={query} onChange={event => setQuery(event.target.value)} /></label>
                                    <label className="mk-sort" title={`Sorted by ${SORTS[sort][0].toLowerCase()}`}><ArrowUpDown aria-hidden="true" />
                                        <select aria-label="Sort your watchlist" value={sort} onChange={event => setSort(event.target.value)}>{Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</select>
                                    </label>
                                </div>
                                <Segment className="mk-wide" label="Stocks to show" value={filter} onChange={setFilter} options={[['all', `All (${counts[0]})`], ['up', `Gainers (${counts[1]})`], ['down', `Losers (${counts[2]})`]]} />
                                {rows.length ? (
                                    <ul className="mk-stocks" aria-label="My watchlist">
                                        {rows.map(item => <StockRow key={item.symbol} stock={item} prices={recent[item.symbol] ?? []} alerts={active.filter(alert => alert.symbol === item.symbol).length}
                                            selected={item.symbol === stock.symbol} disabled={watch.disabled} onSelect={pick} onToggle={watch.toggle} />)}
                                    </ul>
                                ) : <p className="mk-empty">{term ? 'No saved stock matches your search.' : filter === 'up' ? 'None of your stocks are up over the past 24 hours.' : 'None of your stocks are down over the past 24 hours.'}</p>}
                            </>
                        )}
                </section>
                <div className="pg-main" ref={main}>
                    <StockHeader stock={stock} rangeName={range.name} movement={(view.range === '1D' && dayMove(stock)) || movementOf(chart.data, stock.price, range.seconds)} watch={watch} onAlert={() => openTarget()} onTrade={() => onTrade(stock.symbol)} />
                    <PriceHistory stock={stock} chart={chart} view={simple} onChange={onView} backendReady={backendReady} levels={levels} />
                    <section className="mk-card pg-card" aria-label="Distance to target">{watch.ready ? targetPanel() : <p className="mk-empty">Loading your price alerts…</p>}</section>
                </div>
                <AlertCentre watch={watch} stocks={stocks} selectedId={current.id} onPick={alert => { pick(alert.symbol); setDraft(alert.triggeredAt ? null : fromAlert(alert)); }} />
            </div>
            {dialog === 'add' && <AddStock stocks={stocks} watch={watch} onPick={next => pick(next, false)} onClose={() => setDialog(null)} />}
            {dialog === 'alert' && <Modal title={`Alert for ${stock.companyName}`} className="pg-sheet" onClose={() => setDialog(null)}>{targetPanel({ heading: false })}</Modal>}
            {toast}
        </div>
    );
}
