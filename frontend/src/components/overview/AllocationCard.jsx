import { useState } from 'react';
import StockMark from '../landing/StockMark.jsx';
import { allocationOf, shareText } from '../../utils/overview.js';
import { hidden, inr } from '../../utils/format.js';

const RADIUS = 66;
const AROUND = 2 * Math.PI * RADIUS;

export default function AllocationCard({ portfolio, hide }) {
    const [active, setActive] = useState(null);
    const { total, slices } = allocationOf(portfolio);
    const drawn = slices.filter(slice => slice.value > 0);
    const gap = drawn.length > 1 ? 2.5 : 0;
    const shown = slices.find(slice => slice.key === active);
    const money = value => (hide ? hidden : inr(value));
    let turned = 0;

    return (
        <section className="ov-panel ov-allocation" aria-labelledby="ov-allocation">
            <header>
                <h2 id="ov-allocation">Where your money is</h2>
            </header>
            <div className="ov-split">
                <div className="ov-donut">
                    <svg viewBox="0 0 160 160" role="img"
                        aria-label={`Account split: ${drawn.map(slice => `${slice.label} ${shareText(slice.percent)}`).join(', ') || 'no value yet'}`}>
                        <circle className="ov-ring" cx="80" cy="80" r={RADIUS} />
                        {drawn.map(slice => {
                            const length = slice.percent / 100 * AROUND;
                            const start = turned;
                            turned += length;
                            return (
                                <circle key={slice.key} data-slice={slice.key} data-dim={Boolean(shown) && shown !== slice} cx="80" cy="80" r={RADIUS}
                                    strokeDasharray={`${Math.max(1, length - gap)} ${AROUND}`} strokeDashoffset={-start - gap / 2}
                                    onPointerEnter={() => setActive(slice.key)} onPointerLeave={() => setActive(null)} />
                            );
                        })}
                    </svg>
                    <p>
                        <span>{shown ? shown.label : 'Total value'}</span>
                        <strong>{money(shown ? shown.value : total)}</strong>
                        {shown && <span>{shareText(shown.percent)}</span>}
                    </p>
                </div>
                <ul className="ov-legend">
                    {slices.map(slice => (
                        <li key={slice.key} data-active={active === slice.key}
                            onPointerEnter={() => setActive(slice.key)} onPointerLeave={() => setActive(null)}>
                            <i data-slice={slice.key} aria-hidden="true" />
                            {slice.symbol && <StockMark symbol={slice.symbol} />}
                            <span>{slice.label}</span>
                            <b>{shareText(slice.percent)}</b>
                            <small>{money(slice.value)}</small>
                        </li>
                    ))}
                </ul>
            </div>
            {!portfolio.holdings.length && <p className="ov-note">Your account is all cash until you buy a stock.</p>}
        </section>
    );
}
