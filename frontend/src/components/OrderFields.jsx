import { dateTime, dayEnd } from '../utils/format.js';

function Field({ label, note, children }) {
    return (
        <label>
            <span>{label}</span>
            {children}
            {note && <small>{note}</small>}
        </label>
    );
}

export function QuantityField({ form, onChange, disabled, note }) {
    return (
        <Field label="Quantity (shares)" note={note}>
            <input
                value={form.quantity}
                onChange={event => onChange({ quantity: event.target.value })}
                inputMode="numeric"
                required
                disabled={disabled}
            />
        </Field>
    );
}

function PriceField({ name, label, form, onChange, disabled, placeholder, note }) {
    return (
        <Field label={label} note={note}>
            <input
                value={form[name]}
                onChange={event => onChange({ [name]: event.target.value })}
                inputMode="decimal"
                placeholder={placeholder}
                required
                disabled={disabled}
            />
        </Field>
    );
}

/** The price inputs that one order type needs. */
export function PriceFields({ type, form, onChange, disabled, stopReached = false, quote }) {
    const shared = { form, onChange, disabled, placeholder: quote == null ? '0.00' : String(quote) };
    if (type === 'TRAILING_STOP') {
        return (
            <>
                <Field label="Trail by">
                    <select
                        value={form.trailMode}
                        onChange={event => onChange({ trailMode: event.target.value, trailValue: '' })}
                        disabled={disabled}
                    >
                        <option value="percent">Percentage</option>
                        <option value="amount">Amount (INR)</option>
                    </select>
                </Field>
                <PriceField
                    {...shared}
                    name="trailValue"
                    label={form.trailMode === 'percent' ? 'Trailing distance (%)' : 'Trailing distance (INR)'}
                    placeholder={form.trailMode === 'percent' ? '5.00' : '0.00'}
                    note={form.trailMode === 'percent' ? 'From 0.10 to 50.00 percent.' : undefined}
                />
            </>
        );
    }
    return (
        <>
            {type === 'EXIT_PLAN' && (
                <PriceField {...shared} name="takeProfitPrice" label="Take-profit price (INR)" />
            )}
            {['STOP_LOSS', 'STOP_LIMIT', 'EXIT_PLAN'].includes(type) && (
                <PriceField
                    {...shared}
                    name="stopPrice"
                    label="Stop price (INR)"
                    disabled={disabled || stopReached}
                    note={stopReached ? 'Already reached, so it can no longer change.' : undefined}
                />
            )}
            {['LIMIT_BUY', 'LIMIT_SELL', 'STOP_LIMIT'].includes(type) && (
                <PriceField {...shared} name="limitPrice" label="Limit price (INR)" />
            )}
        </>
    );
}

const pad = value => String(value).padStart(2, '0');

/** Now plus some days, in the local format a datetime-local input needs. */
function localInput(days) {
    const date = new Date(Date.now() + days * 86_400_000);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
        + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ExpiryFields({ form, onChange, disabled, keepLabel }) {
    return (
        <>
            <Field
                label="Expiry"
                note={form.timeInForce === 'DAY' ? `Ends ${dateTime(dayEnd())}, when the simulator starts a new day.` : undefined}
            >
                <select
                    value={form.timeInForce}
                    onChange={event => onChange({ timeInForce: event.target.value })}
                    disabled={disabled}
                >
                    {keepLabel && <option value="KEEP">{keepLabel}</option>}
                    <option value="GTC">Until cancelled</option>
                    <option value="DAY">End of day</option>
                    <option value="GTD">Date and time</option>
                </select>
            </Field>
            {form.timeInForce === 'GTD' && (
                <Field label="Expires at (your time)" note="Up to 90 days ahead.">
                    <input
                        type="datetime-local"
                        value={form.expiresAt}
                        min={localInput(0)}
                        max={localInput(90)}
                        onChange={event => onChange({ expiresAt: event.target.value })}
                        required
                        disabled={disabled}
                    />
                </Field>
            )}
        </>
    );
}
