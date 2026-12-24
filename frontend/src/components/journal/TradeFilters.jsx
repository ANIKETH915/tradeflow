import { useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';

import { Modal } from '../Explain.jsx';
import { Segment } from '../PageParts.jsx';
import useMedia from '../../hooks/useMedia.js';
import { dayOf, isNarrowed, NO_FILTERS, shiftDay } from '../../utils/journal.js';

const presets = today => [['today', 'Today', today, today], ['week', 'Past 7 days', shiftDay(today, -6), today], ['month', 'Past 30 days', shiftDay(today, -29), today]];

export default function TradeFilters({ filters, onChange, symbols, nameOf, count }) {
    const small = useMedia('(max-width: 899px)');
    const [sheet, setSheet] = useState(false);
    const [custom, setCustom] = useState(false);
    const today = dayOf(Date.now());
    const { from, to } = filters;
    const preset = !from && !to ? 'all' : presets(today).find(([, , first, last]) => first === from && last === to)?.[0] ?? 'custom';
    const dates = custom ? 'custom' : preset;
    const extra = [filters.symbol, from || to, filters.result, filters.sort !== 'newest'].filter(Boolean).length;
    const wrong = from && to && from > to;

    function chooseDates(key) {
        setCustom(key === 'custom');
        if (key === 'custom') return;
        const [, , first = '', last = ''] = presets(today).find(item => item[0] === key) ?? [];
        onChange({ from: first, to: last });
    }
    const clear = () => { setCustom(false); onChange(NO_FILTERS); };
    const more = (
        <>
            <label className="mk-field"><span>Stock</span><select value={filters.symbol} onChange={event => onChange({ symbol: event.target.value })}><option value="">All stocks</option>{symbols.map(item => <option key={item} value={item}>{nameOf(item)}</option>)}</select></label>
            <label className="mk-field"><span>Dates</span><select value={dates} onChange={event => chooseDates(event.target.value)}><option value="all">All dates</option>{presets(today).map(([key, name]) => <option key={key} value={key}>{name}</option>)}<option value="custom">Choose dates</option></select></label>
            {dates === 'custom' && <>
                <label className="mk-field"><span>From</span><input type="date" value={from} max={today} aria-invalid={Boolean(wrong)} onChange={event => { setCustom(true); onChange({ from: event.target.value }); }} /></label>
                <label className="mk-field"><span>To</span><input type="date" value={to} max={today} aria-invalid={Boolean(wrong)} onChange={event => { setCustom(true); onChange({ to: event.target.value }); }} /></label>
            </>}
            <label className="mk-field"><span>Sale result</span><select value={filters.result} onChange={event => onChange({ result: event.target.value, ...(event.target.value && filters.side === 'BUY' ? { side: 'ALL' } : {}) })}><option value="">Any result</option><option value="profit">Sold at a profit</option><option value="loss">Sold at a loss</option><option value="even">Broke even</option></select></label>
            <label className="mk-field"><span>Order</span><select value={filters.sort} onChange={event => onChange({ sort: event.target.value })}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
            {wrong && <p className="mk-error" role="status">The first date must come before the last one.</p>}
        </>
    );
    return (
        <div className="jn-filters" role="search" aria-label="Find trades">
            <div className="mk-find"><label><Search aria-hidden="true" /><span className="sr-only">Search trades</span><input type="search" value={filters.query} placeholder={small ? 'Company or trade ID' : 'Company, symbol or trade ID'} onChange={event => onChange({ query: event.target.value })} /></label></div>
            <Segment label="Direction" value={filters.side} onChange={side => onChange({ side, ...(side === 'BUY' ? { result: '' } : {}) })} options={[['ALL', 'All'], ['BUY', 'Buys'], ['SELL', 'Sells']]} />
            {small ? <button type="button" className="mk-tool" aria-haspopup="dialog" onClick={() => setSheet(true)}><SlidersHorizontal aria-hidden="true" />Filters{extra > 0 && ` (${extra})`}</button> : more}
            {(isNarrowed(filters) || (filters.sort !== 'newest' && !small)) && <button type="button" className="mk-tool jn-clear" onClick={clear}><X aria-hidden="true" />Clear</button>}
            {small && sheet && (
                <Modal title="Filter trades" className="pg-sheet" onClose={() => setSheet(false)}>
                    <div className="jn-sheet">{more}<div className="wl-buttons"><button type="button" className="ov-button" onClick={clear}>Clear all</button><button type="button" className="ov-button ov-primary" onClick={() => setSheet(false)}>Show {count.toLocaleString('en-IN')} {count === 1 ? 'trade' : 'trades'}</button></div></div>
                </Modal>
            )}
        </div>
    );
}
