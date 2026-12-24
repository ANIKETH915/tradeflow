import { plural } from './OrderImpact.jsx';
import { inr, pct, signedMoney, tone } from '../utils/format.js';
import { distanceTo } from '../utils/priceLevels.js';
import { rewardOf } from '../utils/ticket.js';

const Figure = ({ label, children, note }) => <div><dt>{label}</dt><dd>{children}{note && <small>{note}</small>}</dd></div>;

/** Loss and gain drawn to the same scale, on either side of the average cost. */
function RiskBar({ gain, loss, ratio }) {
    const whole = Math.abs(gain) + Math.abs(loss) || 1;
    return (
        <div className="co-risk">
            <p><span className="negative">{signedMoney(loss)}</span><b>{ratio.toFixed(2)} : 1</b><span className="positive">{signedMoney(gain)}</span></p>
            <div aria-hidden="true"><i data-tone="loss" style={{ flexGrow: Math.abs(loss) / whole }} /><i data-tone="gain" style={{ flexGrow: Math.abs(gain) / whole }} /></div>
            <p><small>If the stop fills</small><small>Reward to risk</small><small>If the take-profit fills</small></p>
        </div>
    );
}

/** What the draft order would do. Every figure comes from the server's estimate, not from this page. */
export default function OrderOutcome({ type, stock, levels, impact, preview, quantity, problem }) {
    const { previews, loading, error } = preview;
    const [first, second] = previews ?? [];
    const plan = rewardOf(previews);
    const buying = type === 'LIMIT_BUY';
    const result = item => <span className={tone(item.estimatedRealizedPnl)}>{signedMoney(item.estimatedRealizedPnl)}</span>;
    return (
        <section className="mk-card pg-card co-outcome" data-empty={!first || undefined} aria-labelledby="co-outcome" aria-busy={loading}>
            <header className="mk-panel-title"><h2 id="co-outcome">Estimated outcome</h2>{first && <span className="mk-hint">Only if the order fills</span>}</header>
            {!first ? (
                <p className="mk-hint">{problem || (loading ? 'Working out the result…' : error || 'Set a price to see what this order would do to your account.')}</p>
            ) : (
                <>
                    <div>
                        {plan && plan.ratio !== null && <RiskBar {...plan} />}
                        <dl className="pg-figures">
                            <Figure label={buying ? 'Most it can cost' : plan ? 'Sale value at take-profit' : 'Estimated sale value'}>{inr(first.estimatedValue)}</Figure>
                            {plan && <Figure label="Sale value at stop">{inr(second.estimatedValue)}</Figure>}
                            <Figure label="Held while waiting">{!impact.waiting ? 'Nothing' : buying ? inr(first.estimatedValue) : plural(quantity, 'share')}</Figure>
                            {levels.map(level => {
                                const { amount, percent } = distanceTo(stock.price, level.price, true);
                                return <Figure key={level.key} label={`${level.label} distance`} note={pct(percent)}>{signedMoney(amount)}</Figure>;
                            })}
                            {buying ? <Figure label="Average cost after">{inr(first.averageCostAfter)}</Figure>
                                : plan ? plan.ratio === null && first.estimatedRealizedPnl != null && <><Figure label="Take-profit result" note={pct(first.estimatedReturnPercent)}>{result(first)}</Figure><Figure label="Stop result" note={pct(second.estimatedReturnPercent)}>{result(second)}</Figure></>
                                    : first.estimatedRealizedPnl != null && <Figure label={first.estimatedRealizedPnl < 0 ? 'Potential loss' : 'Potential profit'} note={pct(first.estimatedReturnPercent)}>{result(first)}</Figure>}
                        </dl>
                    </div>
                    {!impact.waiting && <p className="mk-hint" role="status">The current price already meets this order, so it would fill right away.</p>}
                    <p className="mk-hint">{['LIMIT_BUY', 'LIMIT_SELL'].includes(type) ? 'The price may never reach your limit, and the order then stays unfilled.'
                        : type === 'STOP_LIMIT' ? 'If the price drops past your limit, the order keeps waiting and your shares are not sold.'
                            : 'A stop sells at the next simulated price, which can be lower than your stop. It does not cap your loss.'}</p>
                </>
            )}
        </section>
    );
}
