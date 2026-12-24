import { useRef, useState } from 'react';
import { ArrowRight, Bell, Check } from 'lucide-react';

import StockMark from './landing/StockMark.jsx';
import useDismiss from '../hooks/useDismiss.js';
import { unreadAlertCount } from '../services/watchlistApi.js';
import { dateTime, inr } from '../utils/format.js';

/** The bell in the top bar: price alerts that have gone off, newest first. */
export default function AlertBell({ watch, stocks, navigate }) {
    const [open, setOpen] = useState(false);
    const root = useRef(null);
    const button = useRef(null);
    useDismiss(open, () => setOpen(false), root, button);
    const unread = unreadAlertCount(watch.alerts);
    const reached = watch.alerts.filter(alert => alert.triggeredAt)
        .sort((a, b) => Boolean(a.acknowledgedAt) - Boolean(b.acknowledgedAt) || Date.parse(b.triggeredAt) - Date.parse(a.triggeredAt)).slice(0, 5);
    const waiting = watch.alerts.length - watch.alerts.filter(alert => alert.triggeredAt).length;
    return (
        <div className="tn-profile tn-alerts" ref={root}>
            <button type="button" className="tn-icon" ref={button} aria-expanded={open} aria-controls="alert-menu"
                aria-label={unread > 0 ? `Price alerts, ${unread} unread` : 'Price alerts'} onClick={() => setOpen(!open)}>
                <Bell aria-hidden="true" />{unread > 0 && <i className="tn-dot" />}
            </button>
            {open && (
                <div className="tn-menu" id="alert-menu">
                    <strong>Price alerts</strong>
                    {reached.length ? (
                        <ul>
                            {reached.map(alert => {
                                const name = stocks.find(stock => stock.symbol === alert.symbol)?.companyName ?? alert.symbol;
                                return (
                                    <li key={alert.id} data-new={!alert.acknowledgedAt || undefined}>
                                        <StockMark symbol={alert.symbol} />
                                        <p><b>{name} reached {inr(alert.targetPrice)}</b><small>{dateTime(alert.triggeredAt)}</small></p>
                                        {!alert.acknowledgedAt && (
                                            <button type="button" title="Mark as read" aria-label={`Mark ${name} alert as read`} disabled={watch.disabled} onClick={() => watch.readAlert(alert.id)}><Check aria-hidden="true" /></button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    ) : <p>{waiting ? `${waiting} ${waiting === 1 ? 'alert is' : 'alerts are'} watching prices. None has gone off yet.` : 'Choose a price for a stock and you will hear about it here when it gets there.'}</p>}
                    <button type="button" onClick={() => { setOpen(false); navigate('watchlist'); }}>
                        {watch.alerts.length ? 'Manage alerts' : 'Set a price alert'}<ArrowRight aria-hidden="true" />
                    </button>
                </div>
            )}
        </div>
    );
}
