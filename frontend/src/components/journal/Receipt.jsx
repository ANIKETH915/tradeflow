import { useState } from 'react';
import { ArrowRight, Check, Copy } from 'lucide-react';

import { Company } from '../TradingActivity.jsx';
import { sideName } from './Timeline.jsx';
import { inr, pct, signedMoney, tone } from '../../utils/format.js';
import { costOf, outcomeOf } from '../../utils/journal.js';

const moment = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });

/** What the shares cost against what they sold for, drawn to one scale. */
function Outcome({ trade }) {
    const cost = costOf(trade);
    const most = Math.max(cost, trade.totalAmount);
    const result = outcomeOf(trade);
    const each = value => `${inr(value / trade.quantity)} a share`;
    return (
        <div className="jn-outcome" data-result={result}>
            <p className={tone(trade.realizedPnl)}><strong>{result === 'even' ? inr(0) : signedMoney(trade.realizedPnl)}</strong> {result === 'even' ? 'Broke even' : <>{result === 'profit' ? 'profit' : 'loss'}{cost > 0 && ` (${pct(trade.realizedPnl / cost * 100)})`}</>}</p>
            <dl>
                <div><dt>Cost basis</dt><dd>{inr(cost)}</dd><i style={{ width: `${cost / most * 100}%` }} /><small>{each(cost)} on average</small></div>
                <ArrowRight aria-hidden="true" />
                <div><dt>Sale value</dt><dd>{inr(trade.totalAmount)}</dd><i style={{ width: `${trade.totalAmount / most * 100}%` }} /><small>{each(trade.totalAmount)}</small></div>
            </dl>
        </div>
    );
}

export default function Receipt({ trade, nameOf, origin, onView, onTrade, onPortfolio }) {
    const [copied, setCopied] = useState('');
    const selling = trade.side === 'SELL';
    const name = nameOf(trade.symbol);
    async function copy() {
        try {
            await navigator.clipboard.writeText(trade.id);
            setCopied(trade.id);
        } catch {
            setCopied('');
        }
    }
    return (
        <div className="jn-receipt">
            <div className="jn-subject"><Company symbol={trade.symbol} name={name} /><span className="jn-side" data-side={trade.side}>{sideName(trade)}</span></div>
            {selling ? <Outcome trade={trade} /> : (
                <div className="jn-outcome"><p><strong>{inr(trade.totalAmount)}</strong> paid</p><small>{trade.quantity.toLocaleString('en-IN')} {trade.quantity === 1 ? 'share' : 'shares'} at {inr(trade.unitPrice)} each. Profit or loss is recorded when you sell.</small></div>
            )}
            <dl className="mk-facts">
                <div><dt>Quantity</dt><dd>{trade.quantity.toLocaleString('en-IN')} {trade.quantity === 1 ? 'share' : 'shares'}</dd></div>
                <div><dt>Price per share</dt><dd>{inr(trade.unitPrice)}</dd></div>
                <div><dt>{selling ? 'Total received' : 'Total paid'}</dt><dd>{inr(trade.totalAmount)}</dd></div>
                {origin && <div><dt>Order type</dt><dd>{origin}</dd></div>}
                <div><dt>Status</dt><dd>Executed (simulated)</dd></div>
                <div><dt>Executed</dt><dd><time dateTime={trade.executedAt}>{moment.format(new Date(trade.executedAt))}</time></dd></div>
                <div className="jn-id"><dt>Trade ID</dt><dd><code>{trade.id}</code><button type="button" className="mk-close-button" aria-label="Copy trade ID" onClick={copy}>{copied === trade.id ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button><span className="sr-only" role="status">{copied === trade.id && 'Trade ID copied'}</span></dd></div>
            </dl>
            <div className="jn-actions">
                <button type="button" className="ov-button ov-primary" onClick={() => onTrade(trade.symbol, trade.side.toLowerCase())}>Trade again</button>
                <button type="button" className="ov-button" onClick={() => onView(trade.symbol)}>View stock</button>
                <button type="button" className="ov-button" onClick={onPortfolio}>View portfolio</button>
            </div>
            <p className="mk-hint">Trade again opens a new order for you to review. Nothing is bought or sold until you confirm it.</p>
        </div>
    );
}
