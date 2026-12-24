import { ArrowRight } from 'lucide-react';

import { blockingIssues } from './OrderPreview.jsx';
import { rejectionMessage } from '../services/api.js';
import { inr, pct, signedMoney, tone } from '../utils/format.js';
import { stepProblem } from '../utils/planner.js';
import { rewardOf, serverType } from '../utils/ticket.js';

export const plural = (count, word) => `${count.toLocaleString('en-IN')} ${word}${count === 1 ? '' : 's'}`;

export function Row({ label, from, to, strong }) {
    return (
        <div data-strong={strong || undefined}>
            <dt>{label}</dt>
            {to === undefined ? <dd>{from}</dd> : <dd><span>{from}</span><ArrowRight aria-label="to" /><b>{to ?? '—'}</b></dd>}
        </div>
    );
}

/** The account now and after the order. Every figure is an estimate until the order fills. */
export function Impact({ impact, draft, quantity }) {
    const buying = draft.side === 'buy';
    const { cash, shares, owned, value, otherValue, waiting } = impact;
    const planned = draft.type !== 'MARKET' && waiting;
    const plan = draft.type === 'EXIT_PLAN';
    return (
        <dl className="mk-impact">
            {(buying || !planned) && <Row label="Cash" from={inr(cash[0])} to={cash[1] === null ? null : inr(cash[1])} />}
            {shares && <Row label="Available shares" from={shares[0].toLocaleString('en-IN')} to={shares[1]?.toLocaleString('en-IN') ?? null} />}
            {planned && value !== null && <Row label="Held while waiting" from={buying ? inr(value) : plural(quantity, 'share')} />}
            <Row label={planned ? 'Shares owned, if filled' : 'Shares owned'} from={owned[0].toLocaleString('en-IN')} to={owned[1]?.toLocaleString('en-IN') ?? null} />
            <Row strong label={plan ? 'If the take-profit fills' : buying ? 'Estimated cost' : 'Estimated proceeds'} from={value === null ? '—' : inr(value)} />
            {plan && <Row strong label="If the stop fills" from={otherValue === null ? '—' : inr(otherValue)} />}
        </dl>
    );
}

export function Reward({ previews }) {
    const [first] = previews;
    const plan = rewardOf(previews);
    const result = (value, percent) => <span className={tone(value)}>{signedMoney(value)}{percent == null ? '' : ` (${pct(percent)})`}</span>;
    return (
        <section className="mk-reward" aria-label="Risk and reward">
            <h3>Risk and reward</h3>
            <dl>
                {plan ? (
                    <>
                        <Row label="Take-profit result" from={result(plan.gain, previews[0].estimatedReturnPercent)} />
                        <Row label="Stop result" from={result(plan.loss, previews[1].estimatedReturnPercent)} />
                        {plan.ratio !== null && <Row label="Gain for each ₹1 at risk" from={inr(plan.ratio)} />}
                    </>
                ) : first.type.endsWith('_BUY') ? (
                    <>
                        <Row label="Average cost after" from={inr(first.averageCostAfter)} />
                        <Row label="Break-even price" from={inr(first.breakEvenPrice)} />
                    </>
                ) : <Row label="Estimated profit or loss" from={result(first.estimatedRealizedPnl, first.estimatedReturnPercent)} />}
                {!plan && first.triggerDistancePercent != null && <Row label="Price move needed" from={pct(first.triggerDistancePercent)} />}
                {first.allocationAfterPercent != null && !plan && <Row label="Share of your account after" from={`${first.allocationAfterPercent.toFixed(1)}%`} />}
            </dl>
        </section>
    );
}

/** Why this order cannot be placed, in words the trader can act on. */
export function problemOf({ draft, stock, valid, quantity, impact, owned, sellable, previews, planInvalid }) {
    if (!valid) return 'Enter a whole number of shares from 1 to 1,000,000.';
    if (draft.side === 'sell' && quantity > sellable) {
        if (owned === 0) return `You don’t own any ${stock.companyName} shares to sell.`;
        if (sellable === 0) return `All of your ${stock.companyName} shares are held for waiting orders. Cancel an order to sell them.`;
        if (sellable < owned) return `Only ${sellable} of your ${owned} shares can be sold. The rest are held for waiting orders.`;
        return `You own ${plural(owned, 'share')}, so you can sell up to ${owned}.`;
    }
    if (draft.type === 'MARKET') return impact.covered ? '' : 'This costs more than your available virtual cash.';
    const step = stepProblem(serverType(draft), draft.form, stock);
    if (step) return step;
    if (planInvalid) return rejectionMessage('INVALID_EXIT_PRICES');
    const [code] = blockingIssues(previews);
    return code ? rejectionMessage(code) ?? 'This order would be refused.' : '';
}
