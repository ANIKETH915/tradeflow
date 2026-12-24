import StockMark from '../landing/StockMark.jsx';
import { STRATEGIES } from '../../utils/replay.js';

/** Drawings that explain each rule. They are not results. */
function Sketch({ strategy }) {
    return (
        <svg className="lab-sketch" viewBox="0 0 150 46" aria-hidden="true">
            {strategy === 'BUY_HOLD' ? (
                <><rect className="lab-held" x="22" y="4" width="122" height="38" rx="3" /><path className="lab-price" d="M4 34 22 30 40 33 58 22 76 26 96 15 116 20 144 9" /><circle className="lab-buy" cx="22" cy="30" r="4" /></>
            ) : strategy === 'SMA_CROSSOVER' ? (
                <><rect className="lab-held" x="47" y="4" width="65" height="38" rx="3" /><path className="lab-slow" d="M4 27C34 31 56 25 84 20S126 19 146 23" /><path className="lab-fast" d="M4 36C30 42 42 27 56 14S86 2 104 14 126 38 146 38" /><circle className="lab-buy" cx="47" cy="25" r="4" /><circle className="lab-sell" cx="112" cy="19.5" r="4" /></>
            ) : (
                <><path className="lab-limit" d="M4 12H146M4 34H146" /><path className="lab-rsi" d="M4 22C16 10 26 22 36 34S56 44 68 24 88 2 100 8 118 34 130 30 142 18 146 20" /><circle className="lab-buy" cx="36" cy="34" r="4" /><circle className="lab-sell" cx="87" cy="12" r="4" /></>
            )}
        </svg>
    );
}

export default function StrategyPicker({ value, onChange }) {
    return (
        <div className="lab-picker" role="group" aria-label="Strategy">
            {STRATEGIES.map(({ key, name, rule }) => (
                <button type="button" key={key} aria-pressed={value === key} data-strategy={key} onClick={() => onChange(key)}>
                    <b>{name}</b><Sketch strategy={key} /><small>{rule}</small>
                </button>
            ))}
        </div>
    );
}

export function TestSettings({ stocks, config, onChange, valid, busy, disabled, onRun }) {
    return (
        <form className="lab-settings" noValidate onSubmit={event => { event.preventDefault(); onRun(); }}>
            <label className="mk-field lab-stock"><span>Stock</span>
                <span>{config.symbol && <StockMark symbol={config.symbol} />}
                    <select value={config.symbol} onChange={event => onChange({ symbol: event.target.value })}>
                        {!stocks.length && <option value="">No stocks available</option>}
                        {stocks.map(stock => <option key={stock.symbol} value={stock.symbol}>{stock.companyName} ({stock.symbol})</option>)}
                    </select>
                </span>
            </label>
            <label className="mk-field"><span>Period</span>
                <select value={config.range} onChange={event => onChange({ range: event.target.value })}><option value="1D">Past 24 hours</option><option value="7D">Past 7 days</option></select>
            </label>
            <label className="mk-field lab-capital"><span>Starting money (INR)</span>
                <input inputMode="decimal" autoComplete="off" value={config.capital} aria-invalid={!valid} aria-describedby={valid ? undefined : 'lab-capital-error'} onChange={event => onChange({ capital: event.target.value.replaceAll(',', '').trim() })} />
            </label>
            <button type="submit" className="mk-submit" disabled={disabled || busy || !valid || !config.symbol}>{busy ? 'Testing…' : 'Run backtest'}</button>
            {!valid && <p className="mk-error" id="lab-capital-error" role="status">Enter between ₹1,000 and ₹1,00,00,000, with up to two decimals.</p>}
        </form>
    );
}
