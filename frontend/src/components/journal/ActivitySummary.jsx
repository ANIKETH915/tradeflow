import StockMark from '../landing/StockMark.jsx';
import Explain from '../Explain.jsx';
import { inr, signedMoney, tone } from '../../utils/format.js';

const share = (part, total) => (total ? Math.round(part / total * 100) : 0);

/** Totals for the trades that match the filters. */
export default function ActivitySummary({ summary, stocks, scope, realized, note, symbol, onSymbol, nameOf }) {
    const { orders, buys, sells, bought, sold, profit, loss, even } = summary;
    const most = Math.max(...stocks.map(stock => stock.bought + stock.sold), 1);
    return (
        <section className="mk-card pg-card jn-summary" aria-labelledby="jn-summary">
            <header className="mk-panel-title"><h2 id="jn-summary">Activity summary</h2><span className="mk-hint">{scope}</span></header>
            <div className="jn-totals">
                <div>
                    <p className="jn-count"><strong>{orders.toLocaleString('en-IN')}</strong> {orders === 1 ? 'executed order' : 'executed orders'}</p>
                    <div className="jn-split" aria-hidden="true">{buys > 0 && <i data-side="BUY" style={{ flex: buys }} />}{sells > 0 && <i data-side="SELL" style={{ flex: sells }} />}{!orders && <i />}</div>
                    <ul className="jn-sides"><li data-side="BUY"><b>{buys.toLocaleString('en-IN')}</b> {buys === 1 ? 'buy' : 'buys'} ({share(buys, orders)}%)</li><li data-side="SELL"><b>{sells.toLocaleString('en-IN')}</b> {sells === 1 ? 'sell' : 'sells'} ({orders ? 100 - share(buys, orders) : 0}%)</li></ul>
                </div>
                <dl className="pg-figures">
                    <div><dt>Purchase value</dt><dd>{inr(bought)}</dd></div>
                    <div><dt>Sale value</dt><dd>{inr(sold)}</dd></div>
                    <div><dt>Realized P&amp;L <Explain label="Realized P&L" text="The gain or loss on shares you sold, compared with what those shares cost. It is not sales minus purchases." /></dt>
                        <dd className={sells ? tone(realized) : ''}>{sells ? signedMoney(realized) : '—'}{!sells && <small>No sales</small>}</dd></div>
                    <div><dt>Sale results</dt><dd>{sells ? `${profit} up, ${loss} down` : '—'}{even > 0 && <small>{even} broke even</small>}</dd></div>
                </dl>
            </div>
            {stocks.length > 0 && (
                <div className="jn-stocks">
                    <h3>Value traded by stock</h3>
                    <ul>
                        {stocks.slice(0, 5).map(stock => (
                            <li key={stock.symbol}>
                                <button type="button" aria-pressed={symbol === stock.symbol} aria-label={`${nameOf(stock.symbol)}: bought ${inr(stock.bought)}, sold ${inr(stock.sold)}. ${symbol === stock.symbol ? 'Show all stocks' : 'Show only this stock'}`} onClick={() => onSymbol(symbol === stock.symbol ? '' : stock.symbol)}>
                                    <StockMark symbol={stock.symbol} /><span>{nameOf(stock.symbol)}</span>
                                    <span className="jn-bar" aria-hidden="true"><i data-side="BUY" style={{ width: `${stock.bought / most * 100}%` }} /><i data-side="SELL" style={{ width: `${stock.sold / most * 100}%` }} /></span>
                                    <b>{inr(stock.bought + stock.sold)}</b>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {note && <p className="mk-hint">{note}</p>}
        </section>
    );
}
