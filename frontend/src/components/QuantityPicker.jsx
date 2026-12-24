import { Minus, Plus } from 'lucide-react';

import { plural } from './OrderImpact.jsx';
import { validateQuantity } from '../utils/format.js';
import { quickSizes } from '../utils/ticket.js';

/** A share count with buttons, and shortcuts the account can actually cover. */
export default function QuantityPicker({ value, most, disabled, onChange, inputRef, problem, id = 'mk-quantity' }) {
    const quantity = validateQuantity(value) ? Number(value) : 0;
    const sizes = quickSizes(most);
    const step = by => onChange(String(Math.max(1, Math.min(1_000_000, quantity + by))));
    return (
        <div className="mk-field">
            <div className="mk-quantity">
                <label htmlFor={id}>Quantity</label>
                <div>
                    <button type="button" aria-label="One share fewer" disabled={disabled || quantity <= 1} onClick={() => step(-1)}><Minus aria-hidden="true" /></button>
                    <input id={id} ref={inputRef} inputMode="numeric" autoComplete="off" value={value} disabled={disabled}
                        aria-invalid={Boolean(problem)} aria-describedby={problem} onChange={event => onChange(event.target.value.trim())} />
                    <button type="button" aria-label="One share more" disabled={disabled || quantity >= 1_000_000} onClick={() => step(1)}><Plus aria-hidden="true" /></button>
                </div>
            </div>
            {sizes.length > 1 && (
                <div className="mk-sizes" role="group" aria-label="Quick quantities">
                    {sizes.map(size => (
                        <button type="button" key={size} disabled={disabled} aria-pressed={quantity === size} onClick={() => onChange(String(size))}>
                            {size === most && most > 1 ? `Max ${size.toLocaleString('en-IN')}` : plural(size, 'share')}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
