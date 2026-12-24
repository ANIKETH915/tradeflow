import { useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ReceiptText } from 'lucide-react';

import { Modal } from './Explain.jsx';
import { Notice } from './Feedback.jsx';
import ActivitySummary from './journal/ActivitySummary.jsx';
import Receipt from './journal/Receipt.jsx';
import Timeline, { dayName, PAGE, Pager } from './journal/Timeline.jsx';
import TradeCalendar from './journal/TradeCalendar.jsx';
import TradeFilters from './journal/TradeFilters.jsx';
import { ExportMenu, PageHead, useNote } from './PageParts.jsx';
import { useJournal, useOrigins } from '../hooks/useJournal.js';
import useMedia from '../hooks/useMedia.js';
import { downloadAnalytics, saveFile } from '../services/portfolioAnalyticsApi.js';
import { activityOf, bySymbol, filterTrades, isNarrowed, journalCsv, NO_FILTERS, summarize } from '../utils/journal.js';

/** The server's own export stops at this many trades. */
const SERVER_EXPORT = 1000;
const number = value => value.toLocaleString('en-IN');

export default function TradeHistory({ token, history, portfolio, stocks, backendReady, onSelect, onTrade, onNavigate, onLogout, tools }) {
    const [toast, notify] = useNote();
    const [filters, setFilters] = useState(NO_FILTERS);
    const [page, setPage] = useState(0);
    const [picked, setPicked] = useState(null);
    const [sheet, setSheet] = useState(false);
    const [calendar, setCalendar] = useState(false);
    const [exporting, setExporting] = useState(false);
    const beside = useMedia('(min-width: 1021px)');
    const phone = useMedia('(max-width: 899px)');
    const list = useRef(null);
    const journal = useJournal({ token, total: history?.totalElements, backendReady, onLogout });
    const originOf = useOrigins({ token, total: history?.totalElements, backendReady });
    const { trades, total, busy, error, complete } = journal;

    const names = useMemo(() => new Map(stocks.map(stock => [stock.symbol, stock.companyName])), [stocks]);
    const nameOf = symbol => names.get(symbol) ?? symbol;
    const activity = useMemo(() => activityOf(trades), [trades]);
    const symbols = useMemo(() => bySymbol(trades).map(item => item.symbol).sort(), [trades]);
    const shown = useMemo(() => filterTrades(trades, filters, symbol => names.get(symbol) ?? symbol), [trades, filters, names]);
    const summary = useMemo(() => summarize(shown), [shown]);
    // Leave the stock choice out here, so the other stocks stay available to pick.
    const perStock = useMemo(() => bySymbol(filterTrades(trades, { ...filters, symbol: '' }, symbol => names.get(symbol) ?? symbol)), [trades, filters, names]);

    const pages = Math.max(1, Math.ceil(shown.length / PAGE));
    const current = Math.min(page, pages - 1);
    const visible = shown.slice(current * PAGE, (current + 1) * PAGE);
    const trade = shown.find(item => item.id === picked) ?? (beside ? visible[0] : null);
    const narrowed = isNarrowed(filters);
    const day = filters.from && filters.from === filters.to ? filters.from : '';
    const partial = complete || total === null ? '' : `These figures cover the latest ${number(trades.length)} of ${number(total)} trades.`;
    const everything = !narrowed && complete;

    function change(next) {
        setFilters(old => ({ ...old, ...next }));
        setPage(0);
    }
    function turn(next) {
        setPage(next);
        setPicked(null);
        list.current?.scrollIntoView({ block: 'start' });
    }
    function open(id) {
        setPicked(id);
        if (!beside) setSheet(true);
    }
    async function exportTrades(kind) {
        if (exporting) return;
        if (kind === 'shown' || (complete && total > SERVER_EXPORT)) {
            const rows = kind === 'shown' ? shown : trades;
            saveFile(new Blob([journalCsv(rows)], { type: 'text/csv;charset=utf-8' }), kind === 'shown' ? 'tradeflow-trades-filtered.csv' : 'tradeflow-trades.csv');
            notify(`${number(rows.length)} ${rows.length === 1 ? 'trade' : 'trades'} exported.`);
            return;
        }
        setExporting(true);
        try {
            const { truncated } = await downloadAnalytics(token, 'trades', '30D');
            notify(truncated ? 'Only the latest 1,000 trades were exported.' : 'All your trades were exported.');
        } catch (failure) {
            if (failure.status === 401) onLogout('Your session expired. Please sign in again.');
            else notify(failure.message, true);
        } finally {
            setExporting(false);
        }
    }
    const receipt = trade && <Receipt {...{ trade, nameOf }} origin={originOf(trade)} onView={onSelect} onTrade={onTrade} onPortfolio={() => onNavigate('portfolio')} />;
    const calendarView = <TradeCalendar activity={activity} selected={day} onSelect={value => change({ from: value, to: value })} note={partial && 'Older trades that are not loaded have no marks.'} />;

    return (
        <div className="mk pg jn">
            <PageHead title="Order History" text="Review every trade and understand your results." tools={tools}>
                {total > 0 && <>
                    <span className="jn-executed">{number(total)} executed</span>
                    <ExportMenu label="Export journal" disabled={exporting || !backendReady || busy} onExport={exportTrades} files={[
                        ['all', 'Entire journal', complete || total <= SERVER_EXPORT ? `All ${number(total)} trades` : 'The latest 1,000 trades'],
                        ...(narrowed ? [['shown', 'Current filters', `${number(shown.length)} matching ${shown.length === 1 ? 'trade' : 'trades'}`]] : []),
                    ]} />
                </>}
            </PageHead>
            {error && <Notice error>{error}{trades.length > 0 && ' Showing the trades already loaded.'} <button type="button" className="ov-link" onClick={journal.retry}>Try again</button></Notice>}
            {total === null ? !error && <><div className="ov-bone pg-bone-head" role="status" aria-label="Loading your trades" /><div className="ov-bone pg-bone-tall" /></> : !total ? (
                <section className="mk-card pg-card pg-first">
                    <h2>No trades yet</h2><p>Every order you complete is recorded here with its price, time and result.</p>
                    <ol><li>Choose a stock in Market &amp; Trade</li><li>Review the order and confirm it</li><li>Come back to see the receipt</li></ol>
                    <button type="button" className="ov-button ov-primary" onClick={() => onNavigate('market')}>Explore stocks</button>
                </section>
            ) : (
                <>
                    <div className="jn-top">
                        {phone ? (
                            <div className="jn-fold"><button type="button" className="ov-button" aria-expanded={calendar} onClick={() => setCalendar(!calendar)}><CalendarDays aria-hidden="true" />{day ? dayName(day) : 'Calendar'}<ChevronDown aria-hidden="true" /></button>{calendar && calendarView}</div>
                        ) : calendarView}
                        <ActivitySummary {...{ summary, stocks: perStock, nameOf, symbol: filters.symbol }} onSymbol={symbol => change({ symbol })} realized={everything ? portfolio.realizedPnl : summary.realized}
                            scope={day ? dayName(day) : narrowed ? 'Matching trades' : complete ? 'All trades' : 'Latest trades'} note={partial} />
                    </div>
                    <TradeFilters {...{ filters, symbols, nameOf, count: shown.length }} onChange={change} />
                    <div className="jn-main" ref={list}>
                        <section className="mk-card pg-card jn-list" aria-labelledby="jn-list" aria-busy={busy}>
                            <header className="mk-panel-title"><h2 id="jn-list">{day ? dayName(day) : 'Trades'}</h2>
                                {day ? <button type="button" className="ov-link" onClick={() => change({ from: '', to: '' })}>Show all dates</button> : busy && !complete && <span className="mk-hint" role="status">Loading older trades: {number(trades.length)} of {number(total)}</span>}</header>
                            {shown.length ? <><Timeline trades={visible} all={shown} selected={trade?.id} onSelect={open} nameOf={nameOf} /><Pager page={current} pages={pages} count={shown.length} onPage={turn} /></> : (
                                <div className="pg-blank"><ReceiptText aria-hidden="true" /><p>{day && !activity.has(day) ? 'No trades were executed on this date.' : 'No trades match these filters.'}</p><button type="button" className="ov-button" onClick={() => change(NO_FILTERS)}>Show all trades</button></div>
                            )}
                            {!complete && !busy && !error && <div className="jn-older"><span>{number(total - trades.length)} older trades are not loaded or searched.</span><button type="button" className="ov-button" onClick={journal.loadOlder}>Load older trades</button></div>}
                        </section>
                        {beside && <aside className="mk-card pg-card" aria-label="Trade receipt"><h2>Receipt</h2>{receipt || <p className="mk-hint">Choose a trade to see its details.</p>}</aside>}
                    </div>
                </>
            )}
            {!beside && sheet && trade && <Modal title="Receipt" className="pg-sheet" onClose={() => setSheet(false)}>{receipt}</Modal>}
            {toast}
        </div>
    );
}
