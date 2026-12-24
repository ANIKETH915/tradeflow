import { Company, Records } from './TradingActivity.jsx';
import { useTextWidth } from '../hooks/useOverview.js';
import { contributions } from '../utils/equity.js';
import { dateTime, hidden, inr, pct, signedMoney, tone } from '../utils/format.js';

const share = value => (value == null ? '—' : `${value.toFixed(1)}%`);

/** Bars that share one scale and one zero line, so their lengths can be compared. */
export function ResultBars({ rows, hide }) {
    const low = Math.min(0, ...rows.map(row => row.value));
    const high = Math.max(0, ...rows.map(row => row.value));
    const span = high - low || 1;
    return (
        <ul className="an-bars" style={{ '--zero': `${-low / span * 100}%` }}>
            {rows.map(row => (
                <li key={row.label}>
                    <span>{row.label}</span><b className={hide ? '' : tone(row.value)}>{hide ? hidden : signedMoney(row.value)}</b>
                    <div aria-hidden="true"><i data-tone={row.value < 0 ? 'loss' : 'gain'} style={{ left: `${(Math.min(0, row.value) - low) / span * 100}%`, width: `${Math.abs(row.value) / span * 100}%` }} /></div>
                    <small>{row.note}</small>
                </li>
            ))}
        </ul>
    );
}

/** A count split into its parts. */
function Split({ label, parts }) {
    const total = parts.reduce((sum, part) => sum + part.count, 0);
    return (
        <div className="an-split">
            <div role="img" aria-label={`${label}: ${parts.map(part => `${part.count} ${part.name.toLowerCase()}`).join(', ')}`}>
                {total > 0 && parts.filter(part => part.count).map(part => <i key={part.name} data-tone={part.tone} style={{ flexGrow: part.count }} />)}
            </div>
            <ul>{parts.map(part => <li key={part.name} data-tone={part.tone}><b>{part.count.toLocaleString('en-IN')}</b> {part.name}</li>)}</ul>
        </div>
    );
}

export function TradingResults({ stats, performance, range, hide }) {
    const { closedPositions: closed, diversification: spread, day } = performance;
    const holding = item => (item ? <>{item.symbol}<small className={tone(item.unrealizedPnl)}>{pct(item.returnPercent)}</small></> : '—');
    const money = value => (value == null ? '—' : hide ? hidden : inr(value));
    return (
        <section className="mk-card pg-card" aria-labelledby="an-trading">
            <header className="mk-panel-title"><h2 id="an-trading">Trading results</h2><span className="mk-hint">All time</span></header>
            {stats.sellTrades > 0 ? (
                <>
                    <p className="an-rate"><strong>{share(stats.winRate)}</strong> win rate across {stats.sellTrades.toLocaleString('en-IN')} {stats.sellTrades === 1 ? 'sale' : 'sales'}</p>
                    <Split label="Sales" parts={[{ name: 'Profitable', count: stats.wins, tone: 'gain' }, { name: 'Losing', count: stats.losses, tone: 'loss' }, { name: 'Break-even', count: stats.breakeven, tone: 'even' }]} />
                </>
            ) : <p className="mk-empty">No shares sold yet. Your win rate starts with your first sale.</p>}
            <dl className="pg-figures">
                <div title="A position is closed once every share of a stock is sold"><dt>Closed positions</dt><dd>{closed.total}{closed.total > 0 && <small>{closed.wins} won, {closed.losses} lost{closed.breakeven > 0 && `, ${closed.breakeven} even`}</small>}</dd></div>
                {closed.total > 0 && <><div><dt>Average win</dt><dd>{money(closed.averageProfit)}</dd></div><div><dt>Average loss</dt><dd>{money(closed.averageLoss)}</dd></div></>}
                {closed.profitFactor != null && <div title="Total profit divided by total loss on closed positions"><dt>Profit factor</dt><dd>{closed.profitFactor.toFixed(2)}</dd></div>}
                <div><dt>Largest fall, {range}</dt><dd>{performance.maxDrawdownPercent == null ? '—' : `${performance.maxDrawdownPercent.toFixed(2)}%`}<small>From a recorded high</small></dd></div>
                <div title={day ? `Since ${dateTime(day.referenceAt)}` : undefined}><dt>Change today</dt><dd className={hide ? '' : tone(day?.amount)}>{!day ? <>—<small>Needs a balance from before 5:30 am IST</small></> : hide ? pct(day.percent) : <>{signedMoney(day.amount)}<small>{pct(day.percent)}</small></>}</dd></div>
                {spread.holdings > 0 && <><div><dt>Best holding</dt><dd>{holding(performance.bestHolding)}</dd></div>{performance.worstHolding?.symbol !== performance.bestHolding?.symbol && <div><dt>Weakest holding</dt><dd>{holding(performance.worstHolding)}</dd></div>}
                    <div title={spread.effectiveHoldings == null ? undefined : `${spread.holdings} held, spread like ${spread.effectiveHoldings.toFixed(1)} equal holdings`}><dt>Largest holding</dt><dd>{share(spread.largestHoldingPercent)}<small>of your account</small></dd></div></>}
            </dl>
        </section>
    );
}

export function StockResults({ holdings, results, stocks, hide }) {
    const [ref, width] = useTextWidth(960);
    const rows = results.sales ? contributions(holdings, results.sales) : null;
    const nameOf = symbol => stocks.find(stock => stock.symbol === symbol)?.companyName ?? symbol;
    const most = Math.max(...(rows ?? []).map(row => Math.abs(row.total)), .01);
    const gain = value => <span className={hide ? '' : tone(value)}>{hide ? hidden : signedMoney(value)}</span>;
    return (
        <section className="mk-card pg-card mk-activity an-stocks" ref={ref} aria-labelledby="an-stocks">
            <header className="mk-panel-title"><h2 id="an-stocks">Results by stock</h2><span className="mk-hint">All time</span></header>
            {!rows ? <p className="mk-empty">{results.error || 'Adding up your sales…'}</p> : !rows.length ? (
                <p className="mk-empty">Each stock you trade appears here with what it has earned or lost.</p>
            ) : (
                <>
                    <Records wide={width >= 720} lead="total" label="Results by stock"
                        columns={[['name', 'Company'], ['bar', 'Gain or loss'], ['realized', 'Realized'], ['unrealized', 'Unrealized'], ['total', 'Combined'], ['percent', 'Return on cost']]}
                        rows={rows.map(row => ({
                            id: row.symbol, name: <Company symbol={row.symbol} name={nameOf(row.symbol)} note={row.held ? row.symbol : `${row.symbol} · Sold`} />,
                            bar: <span className="an-bar" aria-hidden="true"><i data-tone={row.total < 0 ? 'loss' : 'gain'} style={{ width: `${Math.abs(row.total) / most * 50}%` }} /></span>,
                            realized: row.sold ? gain(row.realized) : <span title="No shares sold yet">—</span>, unrealized: row.held ? gain(row.unrealized) : <span title="You no longer own this stock">—</span>,
                            total: <b>{gain(row.total)}</b>, percent: <span className={tone(row.percent)}>{pct(row.percent)}</span>,
                        }))} />
                    <p className="mk-hint">Return on cost compares each result with what those shares cost, including shares already sold.{!results.complete && ' Realized results cover your latest 1,000 sales.'}{results.error && ' Showing the last loaded results.'}</p>
                </>
            )}
        </section>
    );
}
