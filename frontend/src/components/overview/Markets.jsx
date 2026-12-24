import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import StockMark from '../landing/StockMark.jsx';
import { dayMove } from '../../hooks/useOverview.js';
import { inr, pct, tone } from '../../utils/format.js';

const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

/** The last 24 hours of recorded prices. Draws nothing until there are enough of them. */
export function Spark({ prices }) {
    if (prices.length < 3) return <span className="ov-spark" />;
    const low = Math.min(...prices);
    const span = Math.max(...prices) - low || 1;
    const line = prices.map((price, index) =>
        `${index ? 'L' : 'M'}${(2 + index / (prices.length - 1) * 92).toFixed(1)} ${(29 - (price - low) / span * 26).toFixed(1)}`).join('');
    return (
        <svg className="ov-spark" viewBox="0 0 96 32" preserveAspectRatio="none" aria-hidden="true">
            <path className="ov-spark-fill" d={`${line}V32H2Z`} /><path className="ov-spark-line" d={line} />
        </svg>
    );
}

/** A price that is marked for a moment when a new quote changes it. */
export function Price({ value }) {
    const previous = useRef(value);
    const [move, setMove] = useState(null);
    useEffect(() => {
        if (previous.current === value) return undefined;
        setMove(value > previous.current ? 'up' : 'down');
        previous.current = value;
        const timer = setTimeout(() => setMove(null), 1600);
        return () => clearTimeout(timer);
    }, [value]);
    return <strong className="ov-price" data-move={move}>{inr(value)}</strong>;
}

/** Every simulated stock with its last 24 hours. Each row opens the stock. */
export function MarketList({ stocks, recent, onSelect, onNavigate }) {
    const updated = Math.max(...stocks.map(stock => Date.parse(stock.updatedAt)));
    return (
        <section className="ov-panel ov-markets" aria-labelledby="ov-markets">
            <header>
                <div>
                    <h2 id="ov-markets">Stocks</h2>
                    {stocks.length > 0 && <p>Prices from {clock.format(updated)}. Change over the past 24 hours.</p>}
                </div>
                <button type="button" className="ov-link" onClick={() => onNavigate('market')}>Open markets <ArrowRight aria-hidden="true" /></button>
            </header>
            {stocks.length ? (
                <ul>
                    {stocks.map(stock => {
                        const move = dayMove(stock);
                        return (
                            <li key={stock.symbol}>
                                <button type="button" onClick={() => onSelect(stock.symbol)}>
                                    <StockMark symbol={stock.symbol} />
                                    <span className="ov-company"><b>{stock.companyName}</b><small>{stock.symbol}</small></span>
                                    <Spark prices={recent[stock.symbol] ?? []} />
                                    <Price value={stock.price} />
                                    <small className={tone(move?.amount)}>{move ? pct(move.percent) : '—'}</small>
                                    <ChevronRight aria-hidden="true" />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            ) : <p className="ov-note">Stock prices are unavailable right now.</p>}
        </section>
    );
}
