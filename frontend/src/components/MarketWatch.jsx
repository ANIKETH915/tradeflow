import { useState } from 'react';
import { ArrowDownRight, ArrowUpDown, ArrowUpRight, RefreshCw, Search, Star, X } from 'lucide-react';

import StockMark from './landing/StockMark.jsx';
import { Price, Spark } from './overview/Markets.jsx';
import { dayMove } from '../hooks/useOverview.js';
import { inr, pct, tone } from '../utils/format.js';

const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const moveOf = stock => dayMove(stock)?.percent ?? 0;
const SORTS = {
    symbol: ['Symbol, A to Z', (a, b) => a.symbol.localeCompare(b.symbol)],
    price: ['Highest price', (a, b) => b.price - a.price],
    rise: ['Biggest rise', (a, b) => moveOf(b) - moveOf(a)],
    fall: ['Biggest fall', (a, b) => moveOf(a) - moveOf(b)],
};

function StockRow({ stock, selected, saved, prices, disabled, onSelect, onToggle }) {
    const change = dayMove(stock)?.percent;
    const Arrow = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : null;
    return (
        <li data-selected={selected || undefined}>
            <button type="button" className="mk-stock" aria-pressed={selected} onClick={() => onSelect(stock.symbol)}>
                <StockMark symbol={stock.symbol} />
                <span className="ov-company"><b>{stock.companyName}</b><small>{stock.symbol}</small></span>
                <Spark prices={prices} />
                <span className="mk-stock-price"><Price value={stock.price} /><small className={tone(change)}>{Arrow && <Arrow aria-hidden="true" />}{pct(change)}</small></span>
            </button>
            <button type="button" className="mk-star" aria-pressed={saved} disabled={disabled} onClick={() => onToggle(stock)}
                aria-label={saved ? `Remove ${stock.companyName} from watchlist` : `Add ${stock.companyName} to watchlist`}><Star aria-hidden="true" /></button>
        </li>
    );
}

function QuickView({ portfolio, stock, onSelect, onNavigate, onTrade }) {
    const { holdings } = portfolio;
    return (
        <section className="mk-quick" aria-labelledby="mk-quick">
            <h3 id="mk-quick">Your portfolio</h3>
            <dl>
                <div><dt>Total value</dt><dd>{inr(portfolio.netWorth)}</dd></div>
                <div><dt>Available cash</dt><dd>{inr(portfolio.availableCash)}</dd></div>
            </dl>
            {!holdings.length ? (
                <div className="mk-first">
                    <p>You don’t own any shares right now. Pick a stock, choose one share and review the cost before you confirm.</p>
                    {stock && <button type="button" className="ov-link" onClick={onTrade}>Start with {stock.companyName}</button>}
                </div>
            ) : (
                <ul>
                    {holdings.slice(0, 4).map(holding => (
                        <li key={holding.symbol}>
                            <button type="button" onClick={() => onSelect(holding.symbol)}>
                                <StockMark symbol={holding.symbol} />
                                <span className="ov-company"><b>{holding.symbol}</b><small>{holding.quantity} {holding.quantity === 1 ? 'share' : 'shares'}</small></span>
                                <span className="mk-stock-price"><b>{inr(holding.marketValue)}</b>
                                    <small className={tone(holding.unrealizedPnl)}>{pct(holding.costBasis > 0 ? holding.unrealizedPnl / holding.costBasis * 100 : null)}</small></span>
                            </button>
                        </li>
                    ))}
                    {holdings.length > 4 && <li><button type="button" className="ov-link" onClick={() => onNavigate('portfolio')}>View all {holdings.length} holdings</button></li>}
                </ul>
            )}
        </section>
    );
}

export default function MarketWatch({
    stocks, selected, watch, recent, portfolio, updatedAt, refreshing, canRefresh, closeButton, onClose, onRefresh, onSelect, onNavigate, onTrade,
}) {
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState('symbol');
    const [tab, setTab] = useState('all');
    const saved = stocks.filter(stock => watch.has(stock.symbol));
    const listed = tab === 'saved' ? saved : stocks;
    const term = query.trim().toLowerCase();
    const rows = listed.filter(stock => `${stock.symbol} ${stock.companyName}`.toLowerCase().includes(term)).sort(SORTS[sort][1]);

    return (
        <>
            <header className="mk-panel-title">
                <div><h2 id="mk-watch">Market watch</h2><p>Change over the past 24 hours</p></div>
                {onClose && <button type="button" ref={closeButton} className="mk-close-button" aria-label="Close Market watch" onClick={onClose}><X aria-hidden="true" /></button>}
            </header>
            <div className="mk-find">
                <label><Search aria-hidden="true" />
                    <input type="search" aria-label="Search stocks" placeholder="Search stocks" value={query} onChange={event => setQuery(event.target.value)} />
                </label>
                <label className="mk-sort" title={`Sorted by ${SORTS[sort][0].toLowerCase()}`}><ArrowUpDown aria-hidden="true" />
                    <select aria-label="Sort stocks" value={sort} onChange={event => setSort(event.target.value)}>
                        {Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                </label>
            </div>
            <div className="ov-segment mk-wide" role="group" aria-label="Stocks to show">
                <button type="button" aria-pressed={tab === 'all'} onClick={() => setTab('all')}>All stocks ({stocks.length})</button>
                <button type="button" aria-pressed={tab === 'saved'} onClick={() => setTab('saved')}>Watchlist{watch.ready ? ` (${saved.length})` : ''}</button>
            </div>
            {rows.length ? (
                <ul className="mk-stocks" aria-label={tab === 'saved' ? 'Watchlist' : 'All stocks'}>
                    {rows.map(stock => (
                        <StockRow key={stock.symbol} stock={stock} selected={stock.symbol === selected} saved={watch.has(stock.symbol)}
                            prices={recent[stock.symbol] ?? []} disabled={watch.disabled} onSelect={onSelect} onToggle={watch.toggle} />
                    ))}
                </ul>
            ) : (
                <p className="mk-empty">{term ? 'No stock matches your search.'
                    : tab === 'all' ? 'Stock prices are unavailable right now.'
                        : watch.ready ? 'Tap the star beside a stock to keep it here.' : watch.error || 'Loading your watchlist…'}</p>
            )}
            <QuickView {...{ portfolio, onSelect, onNavigate, onTrade }} stock={stocks.find(stock => stock.symbol === selected)} />
            <footer className="mk-updated">
                <button type="button" disabled={!canRefresh} onClick={onRefresh} aria-label="Refresh prices and account" title="Refresh prices and account"><RefreshCw className={refreshing ? 'spin' : ''} aria-hidden="true" /></button>
                <span>{updatedAt ? `Updated ${clock.format(updatedAt)}` : 'Waiting for prices'} · Simulated prices</span>
            </footer>
        </>
    );
}
