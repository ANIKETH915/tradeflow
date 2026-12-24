import { useState } from 'react';
import { BellPlus, BookOpen, ChartCandlestick, ChevronDown, Maximize2, Minimize2, Star } from 'lucide-react';

import StockMark from './landing/StockMark.jsx';
import { ChartGuide, Modal } from './Explain.jsx';
import { moment } from './TerminalPlot.jsx';
import { Price } from './overview/Markets.jsx';
import { normalizeAlertTarget } from '../services/watchlistApi.js';
import { inr, pct, signedMoney, tone } from '../utils/format.js';

export function AlertDialog({ stock, watch, onClose }) {
    const [direction, setDirection] = useState('ABOVE');
    const [target, setTarget] = useState('');
    const [error, setError] = useState('');
    const price = normalizeAlertTarget(target);
    const met = price && (direction === 'ABOVE' ? stock.price >= Number(price) : stock.price <= Number(price));
    async function submit(event) {
        event.preventDefault();
        if (!price) {
            setError('Enter a price above zero with no more than two decimals.');
            return;
        }
        if (await watch.createAlert(stock, { direction, targetPrice: price })) onClose();
        else setError('The alert was not saved. Try again.');
    }
    return (
        <Modal title={`Price alert for ${stock.companyName}`} onClose={onClose}>
            <form className="mk-form" onSubmit={submit} noValidate>
                <p className="mk-hint">Current simulated price {inr(stock.price)}. An alert tells you when a price is reached. It never buys or sells.</p>
                <div className="ov-segment mk-wide" role="group" aria-label="Alert me when the price is">
                    <button type="button" aria-pressed={direction === 'ABOVE'} onClick={() => setDirection('ABOVE')}>At or above</button>
                    <button type="button" aria-pressed={direction === 'BELOW'} onClick={() => setDirection('BELOW')}>At or below</button>
                </div>
                <label className="mk-field"><span>Target price (INR)</span>
                    <input inputMode="decimal" value={target} placeholder={String(stock.price)} autoComplete="off" aria-invalid={Boolean(error)}
                        onChange={event => { setTarget(event.target.value); setError(''); }} />
                </label>
                {error ? <p className="mk-error" role="alert">{error}</p> : met && <p className="mk-hint">The price already meets this, so the alert will go off right away.</p>}
                <button type="submit" className="ov-button ov-primary" disabled={watch.disabled}>Set price alert</button>
            </form>
        </Modal>
    );
}

export default function StockHeader({ stock, movement, rangeName, watch, expanded, canExpand, onExpand, onPickStock, onAlert, onTrade }) {
    const [dialog, setDialog] = useState(null);
    const saved = watch.has(stock.symbol);
    const name = <><StockMark symbol={stock.symbol} /><span className="ov-company"><b>{stock.companyName}</b><small>{stock.symbol}</small></span></>;
    return (
        <section className="mk-card mk-header" aria-label="Selected stock">
            {onPickStock ? (
                <button type="button" className="mk-name" aria-label={`${stock.companyName}. Change stock`} onClick={onPickStock}>{name}<ChevronDown aria-hidden="true" /></button>
            ) : <div className="mk-name">{name}</div>}
            <div className="mk-actions">
                <button type="button" className="mk-tool" aria-pressed={saved} disabled={watch.disabled} onClick={() => watch.toggle(stock)}
                    aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}>
                    <Star aria-hidden="true" /><span>{saved ? 'In watchlist' : 'Watchlist'}</span>
                </button>
                <button type="button" className="mk-tool" aria-label="Set a price alert" disabled={watch.disabled} onClick={onAlert ?? (() => setDialog('alert'))}><BellPlus aria-hidden="true" /><span>Price alert</span></button>
                {onTrade && <button type="button" className="mk-tool" onClick={onTrade}><ChartCandlestick aria-hidden="true" /><span>Trade</span></button>}
                {canExpand && (
                    <button type="button" className="mk-tool" aria-pressed={expanded} onClick={onExpand} title={expanded ? 'Show Market watch' : 'Hide Market watch to widen the chart'}>
                        {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}<span>{expanded ? 'Restore' : 'Expand'}</span>
                    </button>
                )}
            </div>
            <p className="mk-quote">
                <Price key={stock.symbol} value={stock.price} />
                {movement && (
                    <span className={tone(movement.amount)}>{signedMoney(movement.amount)} ({pct(movement.percent)}) <em>{movement.since ? `since ${moment.format(Date.parse(movement.since))}` : rangeName}</em></span>
                )}
            </p>
            <p className="mk-source">
                <span>Simulated price</span>
                <span>Last update <b className={tone(stock.lastChangePercent)}>{pct(stock.lastChangePercent)}</b></span>
                <button type="button" onClick={() => setDialog('guide')}><BookOpen aria-hidden="true" />Understand this chart</button>
            </p>
            {dialog === 'guide' && <ChartGuide onClose={() => setDialog(null)} />}
            {dialog === 'alert' && <AlertDialog stock={stock} watch={watch} onClose={() => setDialog(null)} />}
        </section>
    );
}
