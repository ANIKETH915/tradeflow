import { Fragment, useState } from 'react';
import { ArrowRight, BellPlus, ChevronDown, Eye, EyeOff, Minus, Plus, ShieldHalf } from 'lucide-react';

import { Modal } from './Explain.jsx';
import StockMark from './landing/StockMark.jsx';
import { plural } from './OrderImpact.jsx';
import { PageHead, PageTabs, useNote } from './PageParts.jsx';
import { AlertDialog } from './StockHeader.jsx';
import { Price, Spark } from './overview/Markets.jsx';
import { useRecentPrices, useTextWidth } from '../hooks/useOverview.js';
import { useWaitingOrders, useWatchActions } from '../hooks/useTradingDesk.js';
import { describePrices, orderTypes } from '../services/conditionalOrdersApi.js';
import { hidden, inr, pct, signedMoney, tone } from '../utils/format.js';
import { allocationOf, share, shareText, startingCapital } from '../utils/overview.js';

/** Where the account's money is. Shares held for orders stay inside their holding, so nothing is counted twice. */
function Allocation({ portfolio, hide }) {
    const [active, setActive] = useState(null);
    const [pinned, setPinned] = useState(null);
    const { slices } = allocationOf(portfolio);
    const lit = active ?? pinned;
    const point = key => ({ onPointerEnter: event => event.pointerType === 'mouse' && setActive(key), onPointerLeave: () => setActive(null) });
    return (
        <div className="pf-allocation">
            <h3 id="pf-allocation">Where your money is</h3>
            <div className="pf-bar" aria-hidden="true">
                {slices.filter(slice => slice.value > 0).map(slice => (
                    <i key={slice.key} data-slice={slice.key} data-dim={lit !== null && lit !== slice.key || undefined} style={{ flexGrow: slice.percent }} title={`${slice.label} ${shareText(slice.percent)}`}
                        {...point(slice.key)} onClick={() => setPinned(pinned === slice.key ? null : slice.key)} />
                ))}
            </div>
            <ul aria-labelledby="pf-allocation">
                {slices.map(slice => (
                    <li key={slice.key} data-active={lit === slice.key || undefined} {...point(slice.key)}>
                        <button type="button" aria-pressed={pinned === slice.key} onClick={() => setPinned(pinned === slice.key ? null : slice.key)}>
                            <i data-slice={slice.key} aria-hidden="true" />{slice.symbol && <StockMark symbol={slice.symbol} />}
                            <span>{slice.label}<small>{hide ? hidden : inr(slice.value)}</small></span><b>{shareText(slice.percent)}</b>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** One holding in full: how its value got here, what is waiting on it, and where to go next. */
function PositionDetail({ holding, waiting, hide, onTrade, onPlan, onAlert }) {
    const money = value => (hide ? hidden : inr(value));
    const most = Math.max(holding.costBasis, holding.marketValue) || 1;
    const perShare = Math.round((holding.currentPrice - holding.averagePrice) * 100) / 100;
    const orders = waiting.items?.filter(order => order.symbol === holding.symbol);
    return (
        <div className="pf-detail">
            <section aria-label="Invested and current value">
                <dl className="pf-compare">
                    <div><dt>Invested</dt><dd>{money(holding.costBasis)}</dd><i aria-hidden="true" style={{ width: `${holding.costBasis / most * 100}%` }} /></div>
                    <div data-tone={holding.unrealizedPnl < 0 ? 'loss' : 'gain'}><dt>Worth now</dt><dd>{money(holding.marketValue)}</dd><i aria-hidden="true" style={{ width: `${holding.marketValue / most * 100}%` }} /></div>
                </dl>
                <p className="mk-hint">
                    {perShare === 0 ? 'The price is the same as your average cost.' : <>The price is <b className={tone(perShare)}>{hide ? pct(holding.costBasis > 0 ? holding.unrealizedPnl / holding.costBasis * 100 : null) : inr(Math.abs(perShare))}</b> {hide ? 'from' : perShare > 0 ? 'above' : 'below'} your average cost.</>}
                </p>
            </section>
            <section aria-label="Shares and orders">
                <dl className="pg-figures">
                    <div><dt>Available to sell</dt><dd>{hide ? '••' : holding.availableQuantity.toLocaleString('en-IN')}</dd></div>
                    <div><dt>Held for orders</dt><dd>{hide ? '••' : holding.reservedQuantity.toLocaleString('en-IN')}</dd></div>
                </dl>
                {!orders ? <p className="mk-hint">{waiting.error || 'Loading pending orders…'}</p> : !orders.length ? <p className="mk-hint">No orders are waiting on this stock.</p> : (
                    <ul className="pf-orders">{orders.map(order => <li key={order.id}><span>{orderTypes[order.type]}</span><b>{hide ? hidden : `${plural(order.quantity, 'share')}, ${describePrices(order)[0]}`}</b></li>)}</ul>
                )}
            </section>
            <div className="pf-actions">
                <button type="button" className="ov-button ov-primary" onClick={() => onTrade(holding.symbol, 'buy')}><Plus aria-hidden="true" />Buy more</button>
                <button type="button" className="ov-button" disabled={!holding.availableQuantity} title={holding.availableQuantity ? undefined : 'All of these shares are held for orders'} onClick={() => onTrade(holding.symbol, 'sell')}><Minus aria-hidden="true" />Sell shares</button>
                <button type="button" className="ov-button" disabled={!holding.availableQuantity} onClick={() => onPlan({ symbol: holding.symbol, type: 'EXIT_PLAN', quantity: holding.availableQuantity })}><ShieldHalf aria-hidden="true" />Set exit plan</button>
                <button type="button" className="ov-button" onClick={() => onAlert(holding.symbol)}><BellPlus aria-hidden="true" />Price alert</button>
            </div>
        </div>
    );
}

function Holdings({ portfolio, stocks, hide, recent, waiting, ...actions }) {
    const [ref, width] = useTextWidth(960);
    const [open, setOpen] = useState(null);
    const holdings = [...portfolio.holdings].sort((a, b) => b.marketValue - a.marketValue);
    const money = value => (hide ? hidden : inr(value));
    const toggle = symbol => setOpen(open === symbol ? null : symbol);
    const result = holding => pct(holding.costBasis > 0 ? holding.unrealizedPnl / holding.costBasis * 100 : null);
    const weight = holding => shareText(share(holding.marketValue, portfolio.netWorth));
    const count = holding => (hide ? '••' : holding.quantity.toLocaleString('en-IN'));
    const detail = holding => <PositionDetail {...{ holding, waiting, hide }} {...actions} />;
    const roomy = width >= 940;
    const columns = roomy ? 9 : 7;

    return (
        <section className="mk-card pg-card mk-activity pf-holdings" ref={ref} aria-labelledby="pf-holdings">
            <header className="mk-panel-title"><h2 id="pf-holdings">Holdings <span>{holdings.length}</span></h2><span className="mk-hint">Select a holding for details and actions</span></header>
            {width >= 720 ? (
                <table className="mk-table">
                    <thead><tr><th scope="col">Company</th><th scope="col">Shares</th><th scope="col">Average cost</th><th scope="col">Current price</th><th scope="col">Market value</th><th scope="col">Unrealized P&amp;L</th>
                        {roomy && <><th scope="col">Weight</th><th scope="col">24 hours</th></>}<th scope="col"><span className="sr-only">Details</span></th></tr></thead>
                    <tbody>
                        {holdings.map(holding => (
                            <Fragment key={holding.symbol}>
                                <tr data-open={open === holding.symbol || undefined} onClick={() => toggle(holding.symbol)}>
                                    <th scope="row"><span className="mk-company"><StockMark symbol={holding.symbol} /><span className="ov-company"><b>{holding.companyName}</b><small>{holding.symbol}</small></span></span></th>
                                    <td>{count(holding)}{holding.reservedQuantity > 0 && <small>{hide ? 'Some held' : `${holding.availableQuantity.toLocaleString('en-IN')} available`}</small>}</td>
                                    <td>{money(holding.averagePrice)}</td>
                                    <td><Price value={holding.currentPrice} /></td>
                                    <td>{money(holding.marketValue)}</td>
                                    <td><span className={tone(holding.unrealizedPnl)}>{hide ? '' : signedMoney(holding.unrealizedPnl)}<small>{result(holding)}</small></span></td>
                                    {roomy && <><td>{weight(holding)}</td><td><Spark prices={recent[holding.symbol] ?? []} /></td></>}
                                    <td><button type="button" className="mk-close-button" aria-expanded={open === holding.symbol} aria-label={`${holding.companyName} details`} onClick={event => { event.stopPropagation(); toggle(holding.symbol); }}><ChevronDown aria-hidden="true" /></button></td>
                                </tr>
                                {open === holding.symbol && <tr className="pf-open"><td colSpan={columns}>{detail(holding)}</td></tr>}
                            </Fragment>
                        ))}
                    </tbody>
                </table>
            ) : (
                <ul className="pg-rows">
                    {holdings.map(holding => (
                        <li key={holding.symbol} data-open={open === holding.symbol || undefined}>
                            <button type="button" aria-expanded={open === holding.symbol} onClick={() => toggle(holding.symbol)}>
                                <span className="mk-company"><StockMark symbol={holding.symbol} /><span className="ov-company"><b>{holding.companyName}</b><small>{hide ? holding.symbol : plural(holding.quantity, 'share')}</small></span></span>
                                <span className="pg-worth"><b>{money(holding.marketValue)}</b><small className={tone(holding.unrealizedPnl)}>{hide ? result(holding) : `${signedMoney(holding.unrealizedPnl)} (${result(holding)})`}</small></span>
                                <ChevronDown aria-hidden="true" />
                            </button>
                            {open === holding.symbol && (
                                <div>
                                    <dl className="pg-figures">
                                        <div><dt>Average cost</dt><dd>{money(holding.averagePrice)}</dd></div>
                                        <div><dt>Current price</dt><dd>{inr(holding.currentPrice)}</dd></div>
                                        <div><dt>Share of account</dt><dd>{weight(holding)}</dd></div>
                                        <div><dt>Past 24 hours</dt><dd>{recent[holding.symbol]?.length ? <Spark prices={recent[holding.symbol]} /> : 'No history yet'}</dd></div>
                                    </dl>
                                    {detail(holding)}
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export default function PortfolioView({ token, portfolio, stocks, watchlist, updatedAt, backendReady, hideBalances: hide, onToggleBalances, onTrade, onPlan, onNavigate, onLogout, tools }) {
    const [toast, notify] = useNote();
    const [alerting, setAlerting] = useState(null);
    const watch = useWatchActions({ token, watchlist, backendReady, onLogout, notify });
    const waiting = useWaitingOrders({ token, updatedAt, backendReady, onLogout });
    const recent = useRecentPrices(stocks, backendReady);
    const capital = startingCapital(portfolio);
    const money = value => (hide ? hidden : inr(value));
    const gain = value => <dd className={hide ? '' : tone(value)}>{hide ? hidden : signedMoney(value)}</dd>;
    const Icon = hide ? EyeOff : Eye;
    const alertStock = stocks.find(stock => stock.symbol === alerting);

    return (
        <div className="mk pg">
            <PageHead title="Your Portfolio" text="What you own, what it cost and what it is worth now." tools={tools}>
                <PageTabs page="portfolio" onNavigate={onNavigate} />
                <button type="button" className="ov-button ov-primary" onClick={() => onNavigate('market')}>Trade stocks <ArrowRight aria-hidden="true" /></button>
            </PageHead>
            <section className="mk-card pg-card pf-value" aria-label="Account value">
                <div className="pf-total">
                    <h2>Total portfolio value
                        <button type="button" className="mk-close-button" aria-pressed={hide} aria-label={hide ? 'Show balances' : 'Hide balances'} title={hide ? 'Show balances' : 'Hide balances'} onClick={onToggleBalances}><Icon aria-hidden="true" /></button>
                    </h2>
                    <strong>{money(portfolio.netWorth)}</strong>
                    <p><b className={tone(portfolio.totalPnl)}>{hide ? '' : `${signedMoney(portfolio.totalPnl)} `}({pct(share(portfolio.totalPnl, capital))})</b> since you started</p>
                    <p>Started with {money(capital)} virtual cash</p>
                </div>
                <Allocation portfolio={portfolio} hide={hide} />
            </section>
            <dl className="pg-strip" data-count="7">
                <div><dt>Available cash</dt><dd>{money(portfolio.availableCash)}</dd></div>
                <div title="Set aside for buy orders that are waiting"><dt>Reserved cash</dt><dd>{money(portfolio.reservedCash)}</dd></div>
                <div title="What you paid for the shares you still own"><dt>Invested, at cost</dt><dd>{money(portfolio.investedAmount)}</dd></div>
                <div title="What those shares are worth at the current price"><dt>Holdings, at market</dt><dd>{money(portfolio.holdingsValue)}</dd></div>
                <div title="Locked in by shares you have sold"><dt>Realized P&amp;L</dt>{gain(portfolio.realizedPnl)}</div>
                <div title="On shares you still own"><dt>Unrealized P&amp;L</dt>{gain(portfolio.unrealizedPnl)}</div>
                <div><dt>Total P&amp;L</dt>{gain(portfolio.totalPnl)}</div>
            </dl>
            {portfolio.holdings.length ? <Holdings {...{ portfolio, stocks, hide, recent, waiting, onTrade, onPlan }} onAlert={setAlerting} /> : (
                <section className="mk-card pg-card pg-first" aria-labelledby="pf-first">
                    <h2 id="pf-first">You don’t own any shares right now</h2>
                    <p>{portfolio.availableCash > 0 ? <>You have {money(portfolio.availableCash)} in virtual cash ready to use. </> : null}Shares you buy appear here with their cost, value and profit or loss.</p>
                    <ol><li>Open a stock and look at its price chart.</li><li>Choose a small quantity, such as one share.</li><li>Review the cost, then confirm.</li></ol>
                    <button type="button" className="ov-button ov-primary" onClick={() => onNavigate('market')}>Explore markets <ArrowRight aria-hidden="true" /></button>
                </section>
            )}
            {alerting && (alertStock ? <AlertDialog stock={alertStock} watch={watch} onClose={() => setAlerting(null)} />
                : <Modal title="Price unavailable" onClose={() => setAlerting(null)}><p className="mk-hint">This stock has no current price. Refresh and try again.</p></Modal>)}
            {toast}
        </div>
    );
}
