import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Company } from '../TradingActivity.jsx';
import { inr, signedMoney, tone } from '../../utils/format.js';
import { byDay, dateOf, dayOf, outcomeOf, pageLinks, shiftDay, summarize } from '../../utils/journal.js';

const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const long = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
export const PAGE = 20;
export const sideName = trade => (trade.side === 'BUY' ? 'Bought' : 'Sold');

export function dayName(day) {
    const today = dayOf(Date.now());
    return day === today ? 'Today' : day === shiftDay(today, -1) ? 'Yesterday' : long.format(dateOf(day));
}

export default function Timeline({ trades, all, selected, onSelect, nameOf }) {
    return (
        <ol className="jn-days">
            {byDay(trades).map(({ day, items }) => {
                // The heading counts the whole day, even when it continues on another page.
                const whole = summarize(all.filter(trade => dayOf(trade.executedAt) === day));
                return (
                    <li key={day}>
                        <h3>{dayName(day)}<span>{whole.orders} {whole.orders === 1 ? 'order' : 'orders'}{whole.sells > 0 && <>, realized <b className={tone(whole.realized)}>{signedMoney(whole.realized)}</b></>}</span></h3>
                        <ol>
                            {items.map(trade => {
                                const result = outcomeOf(trade);
                                return (
                                    <li key={trade.id} data-side={trade.side}>
                                        <button type="button" aria-pressed={selected === trade.id} onClick={() => onSelect(trade.id)}>
                                            <time dateTime={trade.executedAt}>{clock.format(new Date(trade.executedAt))}</time>
                                            <Company symbol={trade.symbol} name={nameOf(trade.symbol)} />
                                            <span className="jn-side" data-side={trade.side}>{sideName(trade)}</span>
                                            <span className="jn-size">{trade.quantity.toLocaleString('en-IN')} × {inr(trade.unitPrice)}</span>
                                            <span className="pg-worth"><b>{inr(trade.totalAmount)}</b>{result && <small className={tone(trade.realizedPnl)}>{result === 'even' ? 'Broke even' : signedMoney(trade.realizedPnl)}</small>}</span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                    </li>
                );
            })}
        </ol>
    );
}

export function Pager({ page, pages, count, onPage }) {
    return (
        <nav className="pg-pager jn-pager" aria-label="Pages of trades">
            <span>{(page * PAGE + 1).toLocaleString('en-IN')}–{Math.min(count, (page + 1) * PAGE).toLocaleString('en-IN')} of {count.toLocaleString('en-IN')}</span>
            {pages > 1 && (
                <div>
                    <button type="button" className="mk-tool" aria-label="Previous page" disabled={!page} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden="true" /></button>
                    {pageLinks(page, pages).map((item, index) => (item === null ? <i key={`gap${index}`} aria-hidden="true">…</i>
                        : <button type="button" key={item} className="mk-tool" aria-label={`Page ${item + 1}`} aria-current={item === page ? 'page' : undefined} onClick={() => onPage(item)}>{item + 1}</button>))}
                    <button type="button" className="mk-tool" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden="true" /></button>
                </div>
            )}
        </nav>
    );
}
