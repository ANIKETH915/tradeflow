import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { signedMoney } from '../../utils/format.js';
import { dateOf, dayOf, shiftDay, shiftMonth, weeksOf } from '../../utils/journal.js';

const heading = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
const spoken = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function describe(day, facts) {
    if (!facts) return `${spoken.format(dateOf(day))}, no trades`;
    const parts = [facts.buys && `${facts.buys} bought`, facts.sells && `${facts.sells} sold, realized ${signedMoney(facts.realized)}`].filter(Boolean);
    return `${spoken.format(dateOf(day))}, ${parts.join(', ')}`;
}

/** One month of activity. Marks count every loaded trade, whatever else is filtered. */
export default function TradeCalendar({ activity, selected, onSelect, note }) {
    const today = dayOf(Date.now());
    const [month, setMonth] = useState((selected || today).slice(0, 7));
    const [cursor, setCursor] = useState(selected || today);
    const grid = useRef(null);
    // A day chosen in the filters is shown here too.
    useEffect(() => {
        if (!selected) return;
        setMonth(selected.slice(0, 7));
        setCursor(selected);
    }, [selected]);
    const reach = cursor.startsWith(month) ? cursor : `${month}-01`;

    function move(day) {
        if (day > today) return;
        setCursor(day);
        setMonth(day.slice(0, 7));
        requestAnimationFrame(() => grid.current?.querySelector(`[data-day="${day}"]`)?.focus());
    }
    function keys(event) {
        const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (!by) return;
        event.preventDefault();
        move(shiftDay(reach, by));
    }
    return (
        <section className="mk-card pg-card jn-calendar" aria-label="Trade calendar">
            <header>
                <h2 aria-live="polite">{heading.format(dateOf(`${month}-01`))}</h2>
                {month !== today.slice(0, 7) && <button type="button" className="ov-link" onClick={() => setMonth(today.slice(0, 7))}>This month</button>}
                <button type="button" className="mk-close-button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft aria-hidden="true" /></button>
                <button type="button" className="mk-close-button" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight aria-hidden="true" /></button>
            </header>
            <table ref={grid} onKeyDown={keys}>
                <thead><tr>{WEEK.map(name => <th key={name} scope="col" abbr={name}>{name.slice(0, 3)}</th>)}</tr></thead>
                <tbody>
                    {weeksOf(month).map((week, index) => (
                        <tr key={index}>
                            {week.map((day, column) => {
                                if (!day) return <td key={column} />;
                                const facts = activity.get(day);
                                return (
                                    <td key={column}>
                                        <button type="button" data-day={day} data-active={facts ? '' : undefined} aria-pressed={selected === day} aria-current={day === today ? 'date' : undefined}
                                            aria-label={describe(day, facts)} title={facts && describe(day, facts)} disabled={day > today} tabIndex={day === reach ? 0 : -1}
                                            onClick={() => { setCursor(day); onSelect(selected === day ? '' : day); }}>
                                            {Number(day.slice(8))}
                                            <span aria-hidden="true">{facts && ['buys', 'profit', 'loss', 'even'].filter(key => facts[key]).map(key => <i key={key} data-kind={key} />)}</span>
                                        </button>
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
            <ul className="jn-legend" aria-label="Calendar marks"><li data-kind="buys">Bought</li><li data-kind="profit">Sold at a profit</li><li data-kind="loss">Sold at a loss</li><li data-kind="even">Broke even</li></ul>
            {note && <p className="mk-hint">{note}</p>}
        </section>
    );
}
