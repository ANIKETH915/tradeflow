import BackendConnection from '../BackendConnection.jsx';
import { useBackendReadiness } from '../../context/BackendReadinessContext.jsx';
import { STOCKS, percent, rupees, toneOf } from './sampleMarket.js';
import StockMark from './StockMark.jsx';
import { line, scale } from './parts.jsx';

function Spark({ prices }) {
    const y = scale(prices, 2, 34, .06);
    return (
        <svg className="lp-spark" viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true">
            <path d={line(prices.map((price, i) => [i / (prices.length - 1) * 120, y(price)]))} />
        </svg>
    );
}

/** The five stocks under the headline. Choosing one opens it in the chart further down. */
export default function PriceStrip({ market, onChoose }) {
    const { ready } = useBackendReadiness();
    return (
        <div className="lp-strip">
            <div className="lp-strip-head">
                <p>{market.live ? 'Simulated prices right now' : 'Sample prices'}</p>
                {ready ? <p>In rupees. Not live exchange quotes.</p> : <BackendConnection inline />}
            </div>
            <ul>
                {STOCKS.map(({ symbol, name }) => {
                    const { price, last, bars } = market.of(symbol);
                    return (
                        <li key={symbol}>
                            <button type="button" onClick={() => onChoose(symbol)} aria-label={`Open the ${name} chart`}>
                                <StockMark symbol={symbol} />
                                <span className="lp-strip-name"><b>{name}</b><small>{symbol}</small></span>
                                <Spark prices={bars.map(bar => bar.close)} />
                                <span className="lp-strip-price"><b>{rupees(price)}</b><small data-tone={toneOf(last)}>{percent(last)}</small></span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
