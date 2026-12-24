import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

import EquityChart from './EquityChart.jsx';
import { Notice } from './Feedback.jsx';
import { ExportMenu, PageHead, PageTabs, Segment, useNote } from './PageParts.jsx';
import { ResultBars, StockResults, TradingResults } from './PerformanceDetails.jsx';
import { useAnalytics, useSales } from '../hooks/useAnalytics.js';
import { downloadAnalytics } from '../services/portfolioAnalyticsApi.js';
import { dateTime } from '../utils/format.js';

export default function PortfolioAnalytics({ token, stocks, updatedAt, backendReady, hideBalances: hide, onToggleBalances, onNavigate, onLogout, tools }) {
    const [toast, notify] = useNote();
    const [range, setRange] = useState('7D');
    const [exporting, setExporting] = useState(false);
    const { analytics, performance, error, retry } = useAnalytics({ token, range, updatedAt, backendReady, onLogout });
    const results = useSales({ token, sells: analytics?.stats.sellTrades, realizedPnl: analytics?.current.realizedPnl, backendReady, onLogout });

    async function exportReport(report) {
        if (exporting || !backendReady) return;
        setExporting(true);
        try {
            const { truncated } = await downloadAnalytics(token, report, range);
            notify(truncated ? 'Only the latest 1,000 trades were exported.' : `${report === 'trades' ? 'Trades' : 'Portfolio'} CSV downloaded.`);
        } catch (failure) {
            if (failure.status === 401) onLogout('Your session expired. Please sign in again.');
            else notify(failure.message, true);
        } finally {
            setExporting(false);
        }
    }

    const account = analytics?.current;
    const switching = Boolean(analytics) && analytics.range !== range;
    const Icon = hide ? EyeOff : Eye;
    return (
        <div className="mk pg">
            <PageHead title="Performance Analytics" text={analytics ? `Updated ${dateTime(analytics.asOf)}` : 'How your account has grown and where the results came from.'} tools={tools}>
                <PageTabs page="analytics" onNavigate={onNavigate} />
                <button type="button" className="ov-button pg-icon" aria-pressed={hide} aria-label={hide ? 'Show balances' : 'Hide balances'} title={hide ? 'Show balances' : 'Hide balances'} onClick={onToggleBalances}><Icon aria-hidden="true" /></button>
                <ExportMenu disabled={exporting || !backendReady || !analytics} onExport={exportReport} files={[
                    ['portfolio', 'Portfolio CSV', `Recorded balances for ${range}, plus your balance now`],
                    ['trades', 'Trades CSV', 'Your completed trades, up to the latest 1,000'],
                ]} />
            </PageHead>
            {error && <Notice error>{error}{analytics && ' Showing the last loaded results.'} <button type="button" className="ov-link" onClick={retry}>Try again</button></Notice>}
            {!analytics ? !error && <><div className="ov-bone pg-bone-tall" role="status" aria-label="Loading your performance" /><div className="ov-bone pg-bone-head" /></> : (
                <div className="pg-main an-body" aria-busy={switching}>
                    <EquityChart history={analytics.history} portfolio={account} asOf={analytics.asOf} range={analytics.range} drawdown={performance.maxDrawdownPercent} hide={hide}
                        toolbar={<Segment label="Range" value={range} onChange={setRange} options={[['1D', '1D', 'Past 24 hours'], ['7D', '7D', 'Past 7 days'], ['30D', '30D', 'Past 30 days']]} />} />
                    <div className="an-pair">
                        <section className="mk-card pg-card" aria-labelledby="an-results">
                            <header className="mk-panel-title"><h2 id="an-results">Profit and loss</h2><span className="mk-hint">All time</span></header>
                            {analytics.stats.totalTrades ? (
                                <ResultBars hide={hide} rows={[
                                    { label: 'Realized', value: account.realizedPnl, note: 'Locked in by shares you sold' },
                                    { label: 'Unrealized', value: account.unrealizedPnl, note: 'On shares you still own' },
                                    { label: 'Total', value: account.totalPnl, note: 'Both together' },
                                ]} />
                            ) : <p className="mk-empty">No trades yet. Profit and loss appear after your first purchase.</p>}
                        </section>
                        <TradingResults stats={analytics.stats} performance={performance} range={analytics.range} hide={hide} />
                    </div>
                    <StockResults holdings={account.holdings} results={results} stocks={stocks} hide={hide} />
                </div>
            )}
            {toast}
        </div>
    );
}
