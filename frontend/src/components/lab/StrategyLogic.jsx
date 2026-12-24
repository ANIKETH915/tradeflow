import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import { readingOf } from './words.js';
import useMedia from '../../hooks/useMedia.js';
import { strategyOf, tradesUntil } from '../../utils/replay.js';

const STEPS = {
    BUY_HOLD: ['Buy as many shares as the money allows at the start.', 'Keep them through every rise and fall.', 'The result depends only on the first and last price.'],
    SMA_CROSSOVER: ['SMA 5 averages the last 5 prices and turns quickly. SMA 20 turns slowly.', 'Buy when the quick line crosses above the slow one.', 'Sell when it crosses back below. In a flat market it can cross often and lose a little each time.'],
    RSI: ['RSI measures recent moves from 0 to 100.', 'Buy at 30 or lower, after a sharp fall.', 'Sell at 70 or higher, after a strong rise. In a long fall it can buy too early.'],
};

function Diagram({ strategy }) {
    if (strategy === 'BUY_HOLD') {
        return (
            <svg viewBox="0 0 320 150" role="img" aria-label="Diagram: buy at the start, then hold.">
                <rect className="lab-held" x="52" y="22" width="258" height="104" rx="5" />
                <path className="lab-price" d="M10 104 30 110 52 98 82 106 112 78 142 88 172 60 204 72 236 46 268 58 310 30" />
                <circle className="lab-buy" cx="52" cy="98" r="6" /><text x="52" y="142" textAnchor="middle">Buy once</text><text x="190" y="16" textAnchor="middle">Hold through every move</text>
            </svg>
        );
    }
    if (strategy === 'RSI') {
        return (
            <svg viewBox="0 0 320 150" role="img" aria-label="Diagram: RSI falls to 30, a buy, then rises to 70, a sell.">
                <rect className="lab-band" x="10" y="40" width="282" height="64" />
                <path className="lab-limit" d="M10 40H292M10 104H292" /><text x="298" y="44">70</text><text x="298" y="108">30</text>
                <path className="lab-rsi" d="M10 70C34 44 54 62 76 104S118 134 142 84 178 20 204 26 246 92 292 74" />
                <circle className="lab-buy" cx="76" cy="104" r="6" /><text x="66" y="124" textAnchor="end">Buy at 30</text>
                <circle className="lab-sell" cx="166" cy="40" r="6" /><text x="156" y="22" textAnchor="end">Sell at 70</text>
            </svg>
        );
    }
    return (
        <svg viewBox="0 0 320 150" role="img" aria-label="Diagram: the short average crosses above the long one, a buy, then below it, a sell.">
            <rect className="lab-held" x="92" y="14" width="136" height="112" rx="5" />
            <path className="lab-slow" d="M10 92C66 102 118 78 176 66S262 66 310 78" /><path className="lab-fast" d="M10 116C58 134 82 98 108 62S164 14 196 36 254 124 310 122" />
            <circle className="lab-buy" cx="92" cy="84.5" r="6" /><text x="92" y="142" textAnchor="middle">Buy, crosses above</text>
            <circle className="lab-sell" cx="224" cy="65" r="6" /><text x="224" y="142" textAnchor="middle">Sell, crosses below</text>
            <text className="lab-name" data-line="fast" x="150" y="12" textAnchor="middle">SMA 5</text><text className="lab-name" data-line="slow" x="306" y="96" textAnchor="end">SMA 20</text>
        </svg>
    );
}

export default function StrategyLogic({ strategy, study, index }) {
    const small = useMedia('(max-width: 760px)');
    const [open, setOpen] = useState(false);
    const id = useId();
    const { name } = strategyOf(strategy);
    const result = study?.results[strategy];
    const holding = result?.data ? tradesUntil(result.events, index).holding : 0;
    const title = <>How it works <span>{name}</span></>;
    return (
        <section className="mk-card pg-card lab-logic" aria-labelledby={id}>
            {small ? <h2 id={id}><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><span>{title}</span><ChevronDown aria-hidden="true" /></button></h2> : <h2 id={id}>{title}</h2>}
            {(!small || open) && <div key={strategy}><Diagram strategy={strategy} /><ol>{STEPS[strategy].map(step => <li key={step}>{step}</li>)}</ol></div>}
            {study?.prices.length > 0 && <p className="lab-reading"><b>On the chart now</b>{readingOf(strategy, study.indicators, index, holding, Boolean(result.progress))}</p>}
        </section>
    );
}
