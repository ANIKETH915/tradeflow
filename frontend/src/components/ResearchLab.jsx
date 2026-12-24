import { useCallback, useState } from 'react';
import { ChartNoAxesCombined, Info } from 'lucide-react';

import Comparison from './lab/Comparison.jsx';
import ReplayStudio from './lab/ReplayStudio.jsx';
import RiskPanel from './lab/RiskPanel.jsx';
import StrategyLogic from './lab/StrategyLogic.jsx';
import StrategyPicker, { TestSettings } from './lab/StrategyPicker.jsx';
import { PageHead } from './PageParts.jsx';
import { useBacktest, usePricePreview, useStudy } from '../hooks/useBacktest.js';
import useReplay from '../hooks/useReplay.js';
import { inr } from '../utils/format.js';
import { strategyOf } from '../utils/replay.js';
import { minimumSamples, validCapital } from '../utils/research.js';

const PERIOD = { '1D': 'past 24 hours', '7D': 'past 7 days' };

export default function ResearchLab({ token, stocks, symbol, backendReady, onLogout, tools }) {
    const [strategy, setStrategy] = useState('SMA_CROSSOVER');
    const [chosen, setChosen] = useState({ symbol: '', range: '7D', capital: '100000' });
    const { run, busy, error, start } = useBacktest({ token, onLogout });
    const known = value => stocks.some(stock => stock.symbol === value);
    const config = { ...chosen, symbol: known(chosen.symbol) ? chosen.symbol : known(symbol) ? symbol : stocks[0]?.symbol ?? '' };
    const nameOf = value => stocks.find(stock => stock.symbol === value)?.companyName ?? value;

    const preview = usePricePreview({ symbol: config.symbol, range: config.range, wanted: !run, backendReady });
    const shown = run?.config ?? config;
    const study = useStudy(run?.prices ?? preview.prices, run?.tests);
    const replay = useReplay(study?.prices.length ?? 0, run ? run.id : `${config.symbol}:${config.range}`);
    const { pause, playing } = replay;
    const valid = validCapital(config.capital);
    const outdated = run && !busy && (run.config.symbol !== config.symbol || run.config.range !== config.range || Number(run.config.capital) !== Number(config.capital));

    const change = useCallback(next => {
        if (playing) pause();
        setChosen(old => ({ ...old, ...next }));
    }, [pause, playing]);
    const result = run?.tests[strategy];
    const samples = study?.prices.length ?? 0;
    const describe = item => `${nameOf(item.symbol)}, ${PERIOD[item.range]}`;

    return (
        <div className="mk pg lab">
            <PageHead title="Strategy Lab" text="Test your ideas against past simulated prices." tools={tools} />
            <p className="lab-notice"><Info aria-hidden="true" />Backtesting uses recorded simulated prices and does not affect your holdings.</p>
            <section className="mk-card lab-setup" aria-label="Backtest settings">
                <StrategyPicker value={strategy} onChange={setStrategy} />
                <TestSettings {...{ stocks, config, valid, busy }} disabled={!backendReady} onChange={change} onRun={() => { pause(); start(config); }} />
            </section>
            {error && <p className="mk-error" role="alert">{error}{run && ' The last results are still shown.'}</p>}
            {outdated && <p className="lab-outdated" role="status">These results are for {describe(run.config)}, starting with {inr(run.config.capital)}. Run the backtest to use your new settings.</p>}
            <ReplayStudio {...{ study, strategy, replay }} name={nameOf(shown.symbol)}
                label={`${describe(shown)}. ${run ? `${strategyOf(strategy).name} test` : 'Recorded prices, not tested yet'}`}>
                {busy ? <p className="lab-message" role="status">Testing all three strategies on {nameOf(config.symbol)}…</p>
                    : preview.error && !run ? <p className="mk-error" role="alert">{preview.error} <button type="button" className="ov-link" onClick={preview.retry}>Try again</button></p>
                        : !study ? <div className="ov-bone lab-bone" role="status" aria-label="Loading recorded prices" />
                            : samples < 2 ? <div className="pg-blank"><ChartNoAxesCombined aria-hidden="true" /><p>{samples ? 'Only one price has' : 'No prices have'} been recorded for {nameOf(shown.symbol)} in this period. A new price is recorded about every five minutes.</p></div>
                                : result?.error ? <p className="mk-error" role="alert">{strategyOf(strategy).name} could not be tested. {result.error}</p>
                                    : result && result.data.status !== 'COMPLETE' ? <p className="lab-message">{strategyOf(strategy).name} needs at least {minimumSamples(strategy)} recorded prices. This period has {result.data.samples}. You can still replay the prices.</p>
                                        : result && !study.results[strategy].events.some(event => event.kind === 'fill') ? <p className="lab-message">{study.results[strategy].events.length ? 'No order was filled in this period. Next shows why.' : 'The rule was never met in this period, so there were no trades.'}</p> : null}
            </ReplayStudio>
            <div className="lab-panels">
                {run ? <Comparison {...{ study, run, strategy, replay }} onStrategy={setStrategy} /> : (
                    <section className="mk-card pg-card lab-compare" aria-labelledby="lab-compare">
                        <header className="mk-panel-title"><h2 id="lab-compare">Strategy comparison</h2></header>
                        <div className="pg-blank"><ChartNoAxesCombined aria-hidden="true" /><p>Run a backtest to compare all three strategies on the same prices with the same starting money.</p></div>
                    </section>
                )}
                <StrategyLogic {...{ strategy, study }} index={replay.index} />
                <RiskPanel {...{ token, backendReady, onLogout }} />
            </div>
        </div>
    );
}
