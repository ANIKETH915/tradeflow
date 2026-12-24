import { useState } from 'react';
import StockMark from './landing/StockMark.jsx';
import { inr } from '../utils/format.js';

/** Searches pages and simulated stocks from the top bar. */
export function Finder({ pages, stocks, navigate, select }) {
    const [term, setTerm] = useState('');
    const matches = value => value.toLowerCase().includes(term.trim().toLowerCase());
    const destinations = pages.filter(([, name]) => matches(name));
    const results = stocks.filter(stock => matches(stock.symbol + ' ' + stock.companyName));
    return (
        <>
            <input type="search" aria-label="Search stocks and pages" placeholder="Apple, TSLA, portfolio…"
                value={term} onChange={event => setTerm(event.target.value)}
                onKeyDown={event => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                        if (destinations.length) navigate(destinations[0][0]);
                        else if (results.length) select(results[0].symbol);
                    }
                }} />
            {destinations.length > 0 && <h3>Pages</h3>}
            {destinations.map(([id, label, Icon]) => (
                <button className="desk-result" key={id} onClick={() => navigate(id)}>
                    <Icon size={17} aria-hidden="true" />{label}
                </button>
            ))}
            {results.length > 0 && <h3>Stocks</h3>}
            {results.map(stock => (
                <button className="desk-result" key={stock.symbol} onClick={() => select(stock.symbol)}>
                    <StockMark symbol={stock.symbol} /><span>{stock.companyName} <small>{stock.symbol}</small></span>
                    <b>{inr(stock.price)}</b>
                </button>
            ))}
            {!destinations.length && !results.length && <p role="status">No matching pages or stocks.</p>}
        </>
    );
}
