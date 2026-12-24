import { useEffect, useState } from 'react';
import { useBackendReadiness } from '../context/BackendReadinessContext.jsx';
import { api } from '../services/api.js';
import { STOCKS, percent, rupees, toneOf } from './landing/sampleMarket.js';

const scenes = {
    login: {
        lines: ['Every trade', 'tells a story.'],
        note: 'Your holdings, open orders and trade history are where you left them.',
    },
    register: {
        lines: ['Your first trade', 'starts here.'],
        note: 'Explore the stock market with ₹1,00,000 in virtual funds and learn at your own pace.',
    },
};

const photo = (name, width) => `${import.meta.env.BASE_URL}media/auth/${name}-${width}.webp`;

/** The simulator's own prices, shown once the server has answered. */
function CurrentPrices() {
    const { ready } = useBackendReadiness();
    const [quotes, setQuotes] = useState(null);
    useEffect(() => {
        if (!ready) return undefined;
        const controller = new AbortController();
        api.market(controller.signal).then(setQuotes).catch(() => { /* The page works without prices. */ });
        return () => controller.abort();
    }, [ready]);
    const rows = STOCKS.map(stock => ({ ...stock, ...quotes?.find(quote => quote.symbol === stock.symbol) }));
    return (
        <div className="au-prices" data-shown={Boolean(quotes)} aria-hidden={!quotes}>
            <div>
                <h2>Simulated prices</h2>
                <dl>
                    {rows.map(({ symbol, name, price, lastChangePercent }) => (
                        <div key={symbol}>
                            <dt>{name}</dt>
                            <dd>{price == null ? '–' : rupees(price)} <span data-tone={toneOf(lastChangePercent)}>{price != null && percent(lastChangePercent)}</span></dd>
                        </div>
                    ))}
                </dl>
            </div>
        </div>
    );
}

/** The desk photograph and headline. Both photos stay mounted so switching forms can crossfade. */
export default function AuthVisualPanel({ mode }) {
    const { lines, note } = scenes[mode];
    return (
        <div className="au-intro">
            <div className="au-scene" aria-hidden="true">
                {Object.keys(scenes).map(name => (
                    <img key={name} data-scene={name} data-shown={name === mode} alt="" width="2880" height="1317" decoding="async"
                        fetchPriority={name === mode ? 'high' : 'low'} sizes="max(100vw, 219vh)"
                        srcSet={`${photo(name, 1440)} 1440w, ${photo(name, 2880)} 2880w`} src={photo(name, 2880)} />
                ))}
            </div>
            <div className="au-story" key={mode}>
                <p className="au-headline">
                    {lines.map(text => <span key={text}><span>{text}</span></span>)}
                </p>
                <p className="au-note">{note}</p>
                {mode === 'login' && <CurrentPrices />}
            </div>
        </div>
    );
}
