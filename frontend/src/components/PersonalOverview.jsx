import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { RecentActivity, Waiting } from './overview/Activity.jsx';
import AllocationCard from './overview/AllocationCard.jsx';
import BalanceChart from './overview/BalanceChart.jsx';
import { MarketList } from './overview/Markets.jsx';
import Positions from './overview/Positions.jsx';
import useMedia from '../hooks/useMedia.js';
import { useBalanceHistory, useOrderSummary, useRecentPrices } from '../hooks/useOverview.js';
import { greeting, share, startingCapital } from '../utils/overview.js';
import { inr } from '../utils/format.js';

function Welcome({ name, tools }) {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);
    return (
        <header className="ov-welcome">
            <div>
                <h1>{greeting(now.getHours())}, {name}</h1>
                <p>Your practice account. Prices are simulated and the money is virtual.</p>
            </div>
            <div className="pg-tools mk-tools">{tools}</div>
        </header>
    );
}

const steps = [
    ['Choose a stock', 'Look at its price and how it has moved.'],
    ['Say how many shares', 'You see the full cost before you confirm anything.'],
    ['Follow it here', 'Your shares, your cash and every trade appear on this page.'],
];

function FirstTrade({ cash, onNavigate }) {
    return (
        <section className="ov-panel ov-first" aria-labelledby="ov-first">
            <div>
                <h2 id="ov-first">Make your first practice trade</h2>
                <p>You have {inr(cash)} in virtual cash. One share is enough to see how it works.</p>
                <button type="button" className="ov-button ov-primary" onClick={() => onNavigate('market')}>Choose a stock <ArrowRight aria-hidden="true" /></button>
            </div>
            <ol>{steps.map(([title, text]) => <li key={title}><b>{title}</b><span>{text}</span></li>)}</ol>
        </section>
    );
}

export function OverviewSkeleton() {
    return (
        <div className="ov" role="status" aria-label="Loading your account">
            <div className="ov-bone ov-bone-title" />
            <div className="ov-pair"><div className="ov-bone ov-bone-chart" /><div className="ov-bone ov-bone-chart" /></div>
        </div>
    );
}

export default function PersonalOverview({
    traderName, portfolio, stocks, history, token, alerts, updatedAt, backendReady,
    hideBalances: hide, onToggleBalances, onNavigate, onSelect, onLogout, tools,
}) {
    const [range, setRange] = useState('1D');
    const wide = useMedia('(min-width: 1080px)');
    const recent = useRecentPrices(stocks, backendReady);
    // Loaded here, so a change of layout never loads them again.
    const balances = useBalanceHistory({ token, range, cash: portfolio.cashBalance, updatedAt, backendReady, onLogout });
    const orders = useOrderSummary({ token, updatedAt, backendReady, onLogout });
    const capital = startingCapital(portfolio);
    const returnPercent = portfolio.totalReturnPercent ?? share(portfolio.totalPnl, capital);
    const untraded = history?.totalElements === 0 && !portfolio.holdings.length;

    const account = <BalanceChart {...{ balances, portfolio, capital, returnPercent, updatedAt, backendReady, hide, range }} onToggle={onToggleBalances} onRange={setRange} />;
    const markets = <MarketList {...{ stocks, recent, onSelect, onNavigate }} />;
    const waiting = <Waiting {...{ orders, alerts, stocks, hide, backendReady, onNavigate }} />;
    const welcome = <Welcome name={traderName.trim().split(/\s+/)[0]} tools={tools} />;

    if (untraded) {
        return (
            <div className="ov">
                {welcome}
                <FirstTrade cash={portfolio.availableCash} onNavigate={onNavigate} />
                <div className="ov-pair">{markets}<div className="ov-panel ov-rail">{waiting}</div></div>
                {account}
            </div>
        );
    }
    const allocation = <AllocationCard portfolio={portfolio} hide={hide} />;
    const positions = <Positions holdings={portfolio.holdings} hide={hide} onSelect={onSelect} onNavigate={onNavigate} />;
    const activity = <RecentActivity history={history} stocks={stocks} hide={hide} onNavigate={onNavigate} />;
    return (
        <div className="ov">
            {welcome}
            {wide ? (
                <>
                    <div className="ov-pair">{account}{allocation}</div>
                    <div className="ov-pair">
                        <div className="ov-stack">{positions}{markets}</div>
                        <div className="ov-panel ov-rail">{waiting}{activity}</div>
                    </div>
                </>
            ) : <>{account}{positions}{markets}<div className="ov-panel ov-rail">{waiting}{activity}</div>{allocation}</>}
        </div>
    );
}
