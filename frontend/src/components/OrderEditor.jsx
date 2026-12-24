import { useState } from 'react';

import { Modal } from './Explain.jsx';
import { ExpiryFields, PriceFields, QuantityField } from './OrderFields.jsx';
import { buildChange, orderToForm, orderTypes } from '../services/conditionalOrdersApi.js';
import { dateTime } from '../utils/format.js';
import { stepProblem } from '../utils/planner.js';

/** Dialog for editing one pending order. Mount it with the order's id as its key. */
export default function OrderEditor({ order, stock, disabled, onSave, onClose }) {
    const [form, setForm] = useState(() => orderToForm(order));
    const [error, setError] = useState('');
    const linked = order.exitPlanId !== null;
    const change = patch => {
        setForm(current => ({ ...current, ...patch }));
        setError('');
    };

    function submit(event) {
        event.preventDefault();
        if (disabled) return;
        const result = buildChange(order, form);
        const problem = result.error || (stock && stepProblem(order.type, form, stock, order));
        if (problem) {
            setError(problem);
            return;
        }
        onSave(order, result.change);
        onClose();
    }

    return (
        <Modal title={`Edit ${order.symbol} order`} className="pg-sheet" onClose={onClose}>
            <form className="co-edit" onSubmit={submit} noValidate>
                <p className="mk-hint">
                    {orderTypes[order.type]}. If the current simulated price already meets your new one, the order can fill as soon as you save it.
                </p>
                <div className="mk-terms">
                    {!linked && <QuantityField form={form} onChange={change} disabled={disabled} />}
                    <PriceFields type={order.type} form={form} onChange={change} disabled={disabled}
                        stopReached={order.triggeredAt !== null} />
                    {!linked && (
                        <ExpiryFields form={form} onChange={change} disabled={disabled}
                            keepLabel={order.expiresAt
                                ? `Keep ${dateTime(order.expiresAt)}` : 'Keep until cancelled'} />
                    )}
                </div>
                {linked && (
                    <p className="mk-hint">
                        Both orders of an exit plan share their quantity and expiry. To change those, cancel both and create a new plan.
                    </p>
                )}
                {error && <p className="mk-error" role="alert">{error}</p>}
                <div className="mk-choices">
                    <button type="button" className="ov-button" onClick={onClose}>Keep as it is</button>
                    <button type="submit" className="ov-button ov-primary" disabled={disabled}>Save changes</button>
                </div>
            </form>
        </Modal>
    );
}
