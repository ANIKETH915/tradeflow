import Explain from './Explain.jsx';
import { inr, pct, signedMoney, tone } from '../utils/format.js';

/** The selected stock's position. Its buttons only prepare an order; the trader still reviews it. */
export default function PositionPanel({ stock, holding, disabled, onSell, onClosePosition }) {
    const free = holding?.availableQuantity ?? 0;
    return (
        <section className="mk-card mk-position" aria-labelledby="mk-position">
            <h2 id="mk-position">Your position <span>{stock.symbol}</span></h2>
            {!holding ? <p className="mk-hint">You don’t own any {stock.companyName} shares yet. Your shares, cost and result will show here after you buy.</p> : (
                <>
                    <dl>
                        <div><dt>Shares owned</dt><dd>{holding.quantity.toLocaleString('en-IN')}{holding.reservedQuantity > 0 && <small>{free.toLocaleString('en-IN')} available</small>}</dd></div>
                        <div><dt>Average cost</dt><dd>{inr(holding.averagePrice)}</dd></div>
                        <div><dt>Market value</dt><dd>{inr(holding.marketValue)}</dd></div>
                        <div><dt>Unrealized P&amp;L<Explain term="unrealized" /></dt>
                            <dd className={tone(holding.unrealizedPnl)}>{signedMoney(holding.unrealizedPnl)}<small>{pct(holding.costBasis > 0 ? holding.unrealizedPnl / holding.costBasis * 100 : null)}</small></dd></div>
                    </dl>
                    <div className="mk-choices">
                        {holding.quantity > 1 && <button type="button" className="ov-button" disabled={disabled || free < 1} onClick={onSell}>Sell some</button>}
                        <button type="button" className="ov-button" disabled={disabled || free < 1} onClick={onClosePosition}>{free < holding.quantity && free > 0 ? 'Sell available' : 'Close position'}</button>
                    </div>
                    {free < 1 && <p className="mk-hint">All of these shares are held for waiting orders. Cancel an order to sell them.</p>}
                </>
            )}
        </section>
    );
}
