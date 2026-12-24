import { useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import StockMark from '../landing/StockMark.jsx';
import { Price } from './Markets.jsx';
import { useTextWidth } from '../../hooks/useOverview.js';
import { share } from '../../utils/overview.js';
import { hidden, inr, pct, signedMoney, tone } from '../../utils/format.js';

const returnOf = holding => holding.unrealizedReturnPercent
    ?? (holding.costBasis > 0 ? share(holding.unrealizedPnl, holding.costBasis) : null);

/** Shares held by waiting orders are still owned, but cannot be sold twice. */
function Available({ holding, hide }) {
    if (!holding.reservedQuantity) return null;
    return <small title="The rest are held by waiting orders">{hide ? 'Some held' : `${holding.availableQuantity} available`}</small>;
}

export default function Positions({ holdings, hide, onSelect, onNavigate }) {
    const [ref, width] = useTextWidth(900);
    const [open, setOpen] = useState(null);
    const money = value => (hide ? hidden : inr(value));
    const gain = value => (hide ? hidden : signedMoney(value));
    const count = holding => (hide ? '••' : holding.quantity);

    return (
        <section className="ov-panel ov-positions" aria-labelledby="ov-positions" ref={ref}>
            <header>
                <h2 id="ov-positions">Your holdings</h2>
                {holdings.length > 0 && (
                    <button type="button" className="ov-link" onClick={() => onNavigate('portfolio')}>Open portfolio <ArrowRight aria-hidden="true" /></button>
                )}
            </header>
            {!holdings.length ? (
                <div className="ov-blank">
                    <h3>You don’t own any shares yet</h3>
                    <p>Shares you buy are listed here with what they cost and what they are worth now.</p>
                    <button type="button" className="ov-button ov-primary" onClick={() => onNavigate('market')}>Choose a stock</button>
                </div>
            ) : width >= 760 ? (
                <table className="ov-table">
                    <thead>
                        <tr>
                            <th scope="col">Company</th><th scope="col">Qty</th><th scope="col">Average cost</th><th scope="col">Current price</th>
                            <th scope="col">Market value</th><th scope="col">Unrealized P&amp;L</th><th scope="col">Return</th><th scope="col"><span className="sr-only">Trade</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {holdings.map(holding => (
                            <tr key={holding.symbol}>
                                <th scope="row">
                                    <span><StockMark symbol={holding.symbol} /><span className="ov-company"><b>{holding.companyName}</b><small>{holding.symbol}</small></span></span>
                                </th>
                                <td>{count(holding)}<Available holding={holding} hide={hide} /></td>
                                <td>{money(holding.averagePrice)}</td>
                                <td><Price value={holding.currentPrice} /></td>
                                <td>{money(holding.marketValue)}</td>
                                <td className={tone(holding.unrealizedPnl)}>{gain(holding.unrealizedPnl)}</td>
                                <td className={tone(holding.unrealizedPnl)}>{pct(returnOf(holding))}</td>
                                <td><button type="button" className="ov-trade" aria-label={`Trade ${holding.companyName}`} onClick={() => onSelect(holding.symbol)}>Trade</button></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : (
                <ul className="ov-rows">
                    {holdings.map(holding => {
                        const shown = open === holding.symbol;
                        const id = `holding-${holding.symbol}`;
                        return (
                            <li key={holding.symbol} data-open={shown}>
                                <button type="button" aria-expanded={shown} aria-controls={id} onClick={() => setOpen(shown ? null : holding.symbol)}>
                                    <StockMark symbol={holding.symbol} />
                                    <span className="ov-company"><b>{holding.companyName}</b><small>{hide ? holding.symbol : `${holding.quantity} ${holding.quantity === 1 ? 'share' : 'shares'}`}</small></span>
                                    <span className="ov-worth"><b>{money(holding.marketValue)}</b><small className={tone(holding.unrealizedPnl)}>{hide ? '' : `${gain(holding.unrealizedPnl)} `}({pct(returnOf(holding))})</small></span>
                                    <ChevronDown aria-hidden="true" />
                                </button>
                                {shown && (
                                    <div id={id}>
                                        <dl>
                                            <div><dt>Average cost</dt><dd>{money(holding.averagePrice)}</dd></div>
                                            <div><dt>Current price</dt><dd>{inr(holding.currentPrice)}</dd></div>
                                            <div><dt>Available to sell</dt><dd>{hide ? '••' : holding.availableQuantity}</dd></div>
                                            <div><dt>Held by orders</dt><dd>{hide ? '••' : holding.reservedQuantity}</dd></div>
                                        </dl>
                                        <button type="button" className="ov-button ov-primary" onClick={() => onSelect(holding.symbol)}>Trade {holding.companyName}</button>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
