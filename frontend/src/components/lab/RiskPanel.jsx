import { useState } from 'react';
import { RefreshCw } from 'lucide-react';

import Explain from '../Explain.jsx';
import { Segment } from '../PageParts.jsx';
import { useRisk } from '../../hooks/useBacktest.js';
import { riskBand } from '../../utils/replay.js';

const figure = (value, suffix = '') => (value == null || !Number.isFinite(Number(value)) ? '—' : `${Number(value).toFixed(2)}${suffix}`);

export default function RiskPanel({ token, backendReady, onLogout }) {
    const [range, setRange] = useState('7D');
    const { risk, busy, error, refresh } = useRisk({ token, range, backendReady, onLogout });
    const band = riskBand(risk?.score);
    const score = band ? Math.max(0, Math.min(100, Number(risk.score))) : null;
    const metrics = risk?.metrics;
    const few = metrics && metrics.comparableReturns < 12;
    const kept = risk && risk.range !== range && !busy;
    return (
        <section className="mk-card pg-card lab-risk" aria-labelledby="lab-risk" aria-busy={busy}>
            <header className="mk-panel-title">
                <div><h2 id="lab-risk">Observed portfolio risk</h2><p>Your practice account, not a backtest</p></div>
                <div>
                    <Segment label="Risk period" value={range} onChange={setRange} options={[['1D', '1D', 'Past 24 hours'], ['7D', '7D', 'Past 7 days'], ['30D', '30D', 'Past 30 days']]} />
                    <button type="button" className="mk-tool" aria-label="Refresh risk" title="Refresh risk" disabled={busy || !backendReady} onClick={refresh}><RefreshCw className={busy ? 'spin' : ''} aria-hidden="true" /></button>
                </div>
            </header>
            {error && <p className="mk-error" role="alert">{error}{kept && ` Still showing ${risk.range}.`}</p>}
            {!risk ? !error && <div className="ov-bone" role="status" aria-label="Loading your risk figures" /> : (
                <>
                    <div className="lab-spectrum" data-band={band?.key} style={{ '--score': score ?? 0 }}>
                        <p>{band ? <><b>{figure(risk.score)}</b> out of 100 <em>{band.label}</em></> : <>No score yet</>}</p>
                        <div role="img" aria-label={band ? `Risk score ${figure(risk.score)} out of 100. ${band.label}.` : 'No risk score yet.'}><i /><i /><i />{band && <b />}</div>
                        <ul aria-hidden="true"><li>Lower</li><li>Moderate</li><li>Elevated</li></ul>
                    </div>
                    {!band && <p className="mk-hint">A score needs 12 steady five-minute changes in your balance. {metrics.comparableReturns} {metrics.comparableReturns === 1 ? 'has' : 'have'} been recorded in this period.</p>}
                    <dl className="pg-figures">
                        <div><dt>Concentration <Explain label="Concentration" text="Your largest holding as a share of your whole account." /></dt><dd>{figure(risk.largestStockPercent, '%')}<small>In your largest stock</small></dd></div>
                        <div><dt>Maximum drawdown <Explain label="Maximum drawdown" text="The largest drop from an earlier recorded high in this period." /></dt><dd>{figure(metrics.maxDrawdownPercent, '%')}<small>{metrics.maxDrawdownPercent == null ? 'Needs 2 balances' : 'Largest recorded fall'}</small></dd></div>
                        <div><dt>Volatility <Explain label="Volatility" text="How much your balance usually changes from one five-minute record to the next. It is not a yearly figure." /></dt><dd>{metrics.volatilityPercent > 0 && metrics.volatilityPercent < .01 ? 'Under 0.01%' : figure(metrics.volatilityPercent, '%')}<small>{few ? 'Needs 12 changes' : 'Per record'}</small></dd></div>
                        <div><dt>Sharpe ratio <Explain label="Sharpe ratio" text="The average change divided by volatility, for each record and against a 0% rate. It is not a yearly figure." /></dt><dd>{figure(metrics.sharpePerSample)}<small>{few ? 'Needs 12 changes' : metrics.sharpePerSample == null ? 'Your balance did not move' : 'Per record'}</small></dd></div>
                    </dl>
                    <p className="mk-hint">Based on your recorded portfolio history. This is not a prediction of future performance. The score is 40% concentration, 40% drawdown and 20% volatility, from {metrics.samples.toLocaleString('en-IN')} recorded {metrics.samples === 1 ? 'balance' : 'balances'}.</p>
                </>
            )}
        </section>
    );
}
