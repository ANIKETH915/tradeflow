import { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

import Explain from './Explain.jsx';
import { Impact, problemOf, Reward } from './OrderImpact.jsx';
import QuantityPicker from './QuantityPicker.jsx';
import OrderReview from './OrderReview.jsx';
import { ExpiryFields, PriceFields } from './OrderFields.jsx';
import { useOrderPreviews } from './OrderPreview.jsx';
import { buildOrder, buildPreviews, newOrderId, orderChoices } from '../services/conditionalOrdersApi.js';
import { inr, parsePaise, validateQuantity } from '../utils/format.js';
import { samePrice } from '../utils/orderReview.js';
import { changeDraft, impactOf, orderLimit, serverType, TICKET_TYPES, typesFor } from '../utils/ticket.js';

export default function OrderTicket({
    token, stock, portfolio, draft, onDraft, advanced, busy, paused, repriced, reviewAsked, closeButton,
    onClose, onTrade, onPlace, onDismissRepriced, onQuoteMoved, onReviewHandled, onNavigate,
}) {
    const [reviewed, setReviewed] = useState(null);
    const [placing, setPlacing] = useState(null);
    const [note, setNote] = useState('');
    const [formError, setFormError] = useState('');
    const [more, setMore] = useState(false);
    const quantityInput = useRef(null);

    const { side, type, form } = draft;
    const buying = side === 'buy';
    const kind = serverType(draft);
    const holding = portfolio.holdings.find(item => item.symbol === stock.symbol);
    const owned = holding?.quantity ?? 0;
    // Shares and cash held for waiting orders cannot be used by another order.
    const sellable = holding?.availableQuantity ?? 0;
    const valid = validateQuantity(form.quantity);
    const quantity = valid ? Number(form.quantity) : 0;

    // A review keeps its own price. Later quotes never change it; they only make it outdated.
    const refused = repriced?.symbol === stock.symbol ? repriced : null;
    const market = reviewed?.kind === null ? reviewed : null;
    const moved = Boolean(market) && !placing && (market.outdated || !samePrice(market.price, stock.price));
    const outdated = refused ?? (moved ? market : null);

    const bodies = kind ? buildPreviews(stock.symbol, kind, form)
        : valid ? [{ symbol: stock.symbol, type: buying ? 'MARKET_BUY' : 'MARKET_SELL', quantity }] : [];
    const preview = useOrderPreviews(token, bodies,
        `${stock.price}|${portfolio.availableCash}|${owned}|${sellable}`, !placing && !paused && (Boolean(kind) || advanced || Boolean(market)));
    const { previews } = preview;
    const impact = impactOf({ draft, quantity, price: stock.price, portfolio, owned, sellable, previews });
    // Each half of an exit plan must still be waiting for its price.
    const planInvalid = kind === 'EXIT_PLAN' && Boolean(previews?.some(item => item.priceBasis === 'CURRENT_QUOTE'));
    const problem = problemOf({ draft, stock, valid, quantity, impact, owned, sellable, previews, planInvalid });
    const allowed = !problem && (kind ? true : impact.covered);
    const previewMoved = Boolean(market) && !outdated && !placing && Boolean(previews)
        && !samePrice(previews[0].currentPrice, market.price);

    const limitPrice = kind === 'LIMIT_BUY' ? parsePaise(form.limitPrice) : parsePaise(stock.price);
    const most = orderLimit({ side, price: limitPrice ?? 0n, cash: parsePaise(portfolio.availableCash), sellable });

    useEffect(() => {
        // Once outdated, a review stays outdated even if the price returns.
        if (moved && !market.outdated) setReviewed({ ...market, outdated: true });
    }, [moved, market]);

    useEffect(() => {
        if (reviewed && !moved && !placing && !allowed) {
            setReviewed(null);
            setNote('Your account changed, so the review was closed. Check the order again.');
        }
    }, [reviewed, moved, placing, allowed]);

    useEffect(() => {
        // The server already has a newer quote than this page.
        if (previewMoved) onQuoteMoved();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [previewMoved]);

    useEffect(() => {
        // A market order has finished: filled, refused or unverified. The page reports which.
        if (placing?.market && !busy) {
            setPlacing(null);
            setReviewed(null);
        }
    }, [placing, busy]);

    useEffect(() => {
        if (reviewAsked !== stock.symbol) return;
        onReviewHandled();
        if (allowed && !busy && !paused) review();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reviewAsked]);

    function discard() {
        setReviewed(null);
        setNote('');
        setFormError('');
        onDismissRepriced();
    }
    function change(patch) {
        discard();
        onDraft(changeDraft(draft, patch));
    }
    function review(again) {
        const next = again ?? { side, quantity };
        discard();
        if (again) onDraft(changeDraft({ ...draft, type: 'MARKET' }, { side: again.side, form: { quantity: String(again.quantity) } }));
        setReviewed({
            kind: null, side: next.side, symbol: stock.symbol, quantity: next.quantity, price: stock.price,
            quotedAt: stock.updatedAt, reviewedAt: performance.now(),
        });
    }
    function submit(event) {
        event.preventDefault();
        if (busy || paused || problem || outdated || placing) return;
        if (!kind) {
            review();
            return;
        }
        let order;
        try {
            order = buildOrder(newOrderId(), stock.symbol, kind, form);
        } catch {
            setFormError('Placing orders needs localhost or a secure HTTPS connection.');
            return;
        }
        if (order.error) {
            setFormError(order.error);
            return;
        }
        discard();
        setReviewed({ kind, order, side, symbol: stock.symbol, quantity, price: stock.price, reviewedAt: performance.now() });
    }
    async function confirm() {
        const summary = { impact, previews, price: reviewed.price };
        setNote('');
        if (!reviewed.kind) {
            setPlacing({ ...summary, market: true });
            if (onTrade(reviewed) === false) {
                setPlacing(null);
                setNote('Your account was refreshing. Please confirm again.');
            }
            return;
        }
        setPlacing(summary);
        const problemText = await onPlace(reviewed.order, reviewed.kind);
        setPlacing(null);
        if (problemText) setNote(problemText);
        else setReviewed(null);
    }

    const listed = advanced ? typesFor(side) : ['MARKET', 'LIMIT', ...(['MARKET', 'LIMIT'].includes(type) ? [] : [type])];
    const [, term, explanation] = TICKET_TYPES[type];
    const message = formError || (form.quantity === '' ? 'Enter how many shares you want.' : problem);

    return (
        <>
            <header className="mk-panel-title">
                <div>
                    <h2 id="mk-ticket" tabIndex={-1}>Order ticket <span>{stock.symbol}</span></h2>
                    <p>{stock.companyName} · {inr(stock.price)}</p>
                </div>
                {onClose && <button type="button" ref={closeButton} className="mk-close-button" aria-label="Close order ticket" onClick={onClose}><X aria-hidden="true" /></button>}
            </header>
            <form className="mk-ticket" onSubmit={submit} noValidate>
                <div className="mk-sides" role="group" aria-label="Buy or sell">
                    <button type="button" data-side="buy" aria-pressed={buying} disabled={busy} onClick={() => change({ side: 'buy' })}>Buy</button>
                    <button type="button" data-side="sell" aria-pressed={!buying} disabled={busy} onClick={() => change({ side: 'sell' })}>Sell</button>
                </div>

                <div className="mk-field">
                    <span className="mk-label-row"><label htmlFor="mk-type">Order type</label><Explain term={term} /></span>
                    <select id="mk-type" value={type} disabled={busy} onChange={event => change({ type: event.target.value })}>
                        {listed.map(key => <option key={key} value={key}>{TICKET_TYPES[key][0]}</option>)}
                    </select>
                    <small>{explanation}</small>
                </div>

                <QuantityPicker value={form.quantity} most={most} disabled={busy} inputRef={quantityInput}
                    problem={message ? 'mk-problem' : undefined} onChange={next => change({ form: { quantity: next } })} />

                {kind && (
                    <div className="mk-terms">
                        <PriceFields type={kind} form={form} disabled={busy} quote={stock.price} onChange={next => change({ form: next })} />
                        <ExpiryFields form={form} disabled={busy} onChange={next => change({ form: next })} />
                    </div>
                )}

                <p className="mk-power">
                    <span>{buying ? 'Available cash' : 'Available shares'}<Explain term={buying ? 'cash' : 'shares'} /></span>
                    <b>{buying ? inr(portfolio.availableCash) : sellable.toLocaleString('en-IN')}</b>
                    {(buying ? portfolio.reservedCash : holding?.reservedQuantity) > 0 && (
                        <small>{buying ? inr(portfolio.reservedCash) : holding.reservedQuantity.toLocaleString('en-IN')} more held for waiting orders</small>
                    )}
                </p>

                <section className="mk-preview" aria-label="Before and after this trade" aria-busy={preview.loading}>
                    <h3>Before and after <small>Estimate</small></h3>
                    <Impact {...{ impact, draft, quantity }} />
                    {kind && !previews && !problem && <p>{preview.loading ? 'Working out the result…' : preview.error || 'Enter a price to see the result.'}</p>}
                    {kind && previews && !impact.waiting && !planInvalid && <p>The current price already meets this order, so it would fill right away.</p>}
                </section>
                {advanced && previews && !problem && <Reward previews={previews} />}

                {message && <p className="mk-error" id="mk-problem" role="alert">{message}</p>}
                {note && !reviewed && <p className="mk-hint" role="status">{note}</p>}
                {paused && (
                    <p className="mk-hint" role="status">{paused.text}{paused.page && <button type="button" onClick={() => onNavigate(paused.page)}>Check it now</button>}</p>
                )}

                <button type="submit" className="mk-submit" data-side={side} disabled={busy || Boolean(paused) || Boolean(problem)}>
                    {busy ? 'Working…' : `Review ${kind ? orderChoices[kind].toLowerCase() : `${side} order`}`}
                </button>
                <p className="mk-safe">Virtual money only. You review every order before it is placed.</p>

                {!advanced && (
                    <div className="mk-more">
                        <button type="button" aria-expanded={more} aria-controls="mk-more" onClick={() => setMore(!more)}>More ways to sell <small>Stop-loss, trailing stop, exit plan</small><ChevronDown aria-hidden="true" /></button>
                        {more && (
                            <ul id="mk-more">
                                {['STOP_LOSS', 'STOP_LIMIT', 'TRAILING_STOP', 'EXIT_PLAN'].map(key => (
                                    <li key={key}><button type="button" aria-pressed={type === key} disabled={busy} onClick={() => { setMore(false); change({ side: 'sell', type: key }); document.getElementById('mk-type')?.focus(); }}>
                                        <b>{TICKET_TYPES[key][0]}</b><small>{TICKET_TYPES[key][2]}</small>
                                    </button></li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </form>
            {(reviewed || outdated) && (
                <OrderReview {...{ stock, portfolio, draft, reviewed, outdated, placing, impact, previews, note, sellable }}
                    waitingForPreview={Boolean(reviewed?.kind) && !previews && !preview.error}
                    disabled={busy || Boolean(paused) || previewMoved} onConfirm={confirm} onReview={() => review(outdated)}
                    onClose={() => { discard(); quantityInput.current?.focus({ preventScroll: true }); }} />
            )}
        </>
    );
}
