import StockMark from './landing/StockMark.jsx';
import { Modal } from './Explain.jsx';
import { Impact, plural } from './OrderImpact.jsx';
import { describePrices, orderChoices } from '../services/conditionalOrdersApi.js';
import { dateTime, dayEnd, inr, paiseToNumber, pct, signedMoney, tone } from '../utils/format.js';
import { repriceOrder } from '../utils/orderReview.js';

const DOUBLE_CLICK_MS = 600;
const shares = count => plural(count, 'share');

/** The price moved after the review. Nothing is placed again without a new confirmation. */
function PriceChanged({ review, stock, portfolio, sellable, disabled, onReview, onClose }) {
    const change = repriceOrder(review, stock, portfolio.availableCash, sellable);
    const buying = review.side === 'buy';
    return (
        <Modal title="The price has changed" onClose={onClose}>
            <p className="mk-hint">Your order was not placed. Check the new amount before you confirm again.</p>
            <dl className="mk-facts">
                <div><dt>Order</dt><dd>{buying ? 'Buy' : 'Sell'} {shares(review.quantity)} of {stock.companyName}</dd></div>
                <div><dt>Price you reviewed</dt><dd>{inr(review.price)}</dd></div>
                <div><dt>Price now</dt><dd>{change ? inr(stock.price) : 'Checking…'}</dd></div>
                {change && (
                    <>
                        <div><dt>Difference in total</dt><dd>{signedMoney(paiseToNumber(change.difference))}</dd></div>
                        <div data-strong><dt>{buying ? 'New estimated cost' : 'New estimated proceeds'}</dt><dd>{inr(paiseToNumber(change.value))}</dd></div>
                    </>
                )}
            </dl>
            {change && !change.covered && (
                <p className="mk-error" role="alert">{buying ? 'The new cost is more than your available virtual cash.' : `You no longer have ${shares(review.quantity)} available to sell.`}</p>
            )}
            <div className="mk-choices">
                <button type="button" className="ov-button" onClick={onClose}>Cancel order</button>
                <button type="button" className="mk-submit" data-side={review.side} disabled={disabled || !change?.covered} onClick={onReview}>Review new price</button>
            </div>
        </Modal>
    );
}

export default function OrderReview({
    stock, portfolio, draft, reviewed, outdated, placing, impact, previews, note, sellable, disabled, waitingForPreview, list = 'Open orders', onConfirm, onReview, onClose,
}) {
    if (outdated) return <PriceChanged review={outdated} {...{ stock, portfolio, sellable, disabled, onReview, onClose }} />;

    const { kind, side, quantity, order } = reviewed;
    const buying = side === 'buy';
    // While an order is being placed, keep showing what was confirmed.
    const shown = placing ?? { impact, previews };
    const [first, second] = shown.previews ?? [];
    const terms = kind && kind !== 'EXIT_PLAN' && describePrices({
        type: kind, targetPrice: order.body.limitPrice ?? order.body.stopPrice, triggeredAt: null, trailAmount: null, trailPercent: null, ...order.body,
    });
    const profit = preview => (
        <span className={tone(preview.estimatedRealizedPnl)}>{signedMoney(preview.estimatedRealizedPnl)}{preview.estimatedReturnPercent != null && ` (${pct(preview.estimatedReturnPercent)})`}</span>
    );
    const expiry = { GTC: 'Until cancelled', DAY: dateTime(dayEnd()), GTD: dateTime(order?.body.expiresAt) }[order?.body.timeInForce];

    function confirm() {
        // The second half of a double click on Review must not confirm the order.
        if (performance.now() - reviewed.reviewedAt < DOUBLE_CLICK_MS) return;
        onConfirm();
    }
    return (
        <Modal title={buying ? 'Review your buy order' : 'Review your sell order'} locked={Boolean(placing)} onClose={onClose}>
            <div className="mk-subject">
                <StockMark symbol={stock.symbol} />
                <p><b>{buying ? 'Buy' : 'Sell'} {shares(quantity)} of {stock.companyName}</b><small>{kind ? orderChoices[kind] : 'Market order'} · {stock.symbol}</small></p>
            </div>
            <dl className="mk-facts">
                {!kind && <div><dt>Reviewed price</dt><dd>{inr(reviewed.price)} per share</dd></div>}
                {kind === 'EXIT_PLAN' && <><div><dt>Take-profit price</dt><dd>{inr(order.body.takeProfitPrice)}</dd></div><div><dt>Stop price</dt><dd>{inr(order.body.stopPrice)}</dd></div></>}
                {terms && kind !== 'TRAILING_STOP' && <div><dt>Your price</dt><dd>{terms.filter(Boolean).join(', ')}</dd></div>}
                {kind === 'TRAILING_STOP' && <div><dt>Trailing distance</dt><dd>{order.body.trailAmount ? inr(order.body.trailAmount) : `${order.body.trailPercent}%`}</dd></div>}
                {kind && <div><dt>Expires</dt><dd>{expiry}</dd></div>}
                {!buying && first && kind !== 'EXIT_PLAN' && <div><dt>Estimated profit or loss</dt><dd>{profit(first)}</dd></div>}
                {second && <><div><dt>Take-profit result</dt><dd>{profit(first)}</dd></div><div><dt>Stop result</dt><dd>{profit(second)}</dd></div></>}
            </dl>
            <Impact impact={shown.impact} draft={draft} quantity={quantity} />
            <p className="mk-hint">
                {!kind ? 'The order fills at the price you reviewed, or not at all. If the price changes first, you will be asked to review it again.'
                    : shown.impact.waiting ? `${buying ? 'Cash is' : 'Shares are'} held while this order waits. You can edit or cancel it under ${list}.${['STOP_LOSS', 'TRAILING_STOP', 'EXIT_PLAN'].includes(kind) ? ' A stop can sell below its trigger price.' : ''}`
                        : 'The current price already meets this order, so it should fill right away.'}
            </p>
            {note && <p className="mk-error" role="alert">{note}</p>}
            <div className="mk-choices">
                <button type="button" className="ov-button" disabled={Boolean(placing)} onClick={onClose}>Edit order</button>
                <button type="button" className="mk-submit" data-side={side} disabled={disabled || Boolean(placing) || waitingForPreview} onClick={confirm}>
                    {placing ? 'Placing order…' : `Confirm ${side} order`}
                </button>
            </div>
        </Modal>
    );
}
