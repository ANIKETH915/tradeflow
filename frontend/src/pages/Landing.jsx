import { useEffect, useRef, useState } from 'react';
import {
    ArrowRight,
    ArrowUpRight,
    Bell,
    BookOpen,
    ChartCandlestick,
    ChartNoAxesCombined,
    ChevronDown,
    ClipboardList,
    FlaskConical,
    LayoutDashboard,
    Menu,
    Moon,
    Radio,
    ShieldCheck,
    Sun,
    Wallet,
    X,
} from 'lucide-react';
import Brand from '../components/Brand.jsx';
import BackendConnection from '../components/BackendConnection.jsx';
import ProductTour from '../components/landing/ProductTour.jsx';
import {
    AnalyticsArcMotif,
    ConceptMiniDiagram,
    HeroWorkspacePreview,
} from '../components/landing/LandingIllustrations.jsx';

const NAVIGATION = [
    ['platform', 'Platform'],
    ['features', 'Features'],
    ['how-it-works', 'How it works'],
    ['about', 'Why TradeFlow'],
    ['faq', 'FAQ'],
];

const CONTAINER = 'mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-10';
const PRIMARY_BTN =
    'inline-flex min-h-11 items-center justify-center gap-2.5 rounded-md bg-action px-5 py-2.5 text-sm font-semibold text-action-ink transition-opacity hover:opacity-90';
const SECONDARY_BTN =
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-rule bg-panel px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-raised';
const EYEBROW = 'font-mono text-[11px] font-medium uppercase tracking-[0.17em] text-action';
const SECTION_TITLE = 'text-[clamp(1.75rem,3vw,2.6rem)] font-semibold leading-[1.14] tracking-tight text-ink';

const HIGHLIGHTS = [
    {
        code: '01',
        title: '₹1,00,000 starting virtual capital',
        detail: 'Every new paper account opens with virtual INR funds ready to practice.',
        featured: true,
    },
    {
        code: '02',
        title: 'Educational paper trading',
        detail: 'Built to practice order planning, chart reading, and portfolio review.',
    },
    {
        code: '03',
        title: 'No real-money transactions',
        detail: 'Zero deposits, zero brokerage connections, and zero financial risk.',
    },
    {
        code: '04',
        title: 'Simulated market environment',
        detail: 'Server-recorded simulated quotes delivered via WebSocket updates.',
    },
    {
        code: '05',
        title: 'Portfolio & strategy research',
        detail: 'Performance analytics, CSV exports, and historical strategy backtesting.',
    },
];

const JOURNEY_STEPS = [
    {
        step: '01',
        title: 'Create an account',
        copy: 'Register in seconds with your display name, email, and password — no payment details required.',
    },
    {
        step: '02',
        title: 'Receive ₹1,00,000 in virtual capital',
        copy: 'Your isolated paper account is credited automatically so you can plan realistic position sizes.',
    },
    {
        step: '03',
        title: 'Explore the simulated market',
        copy: 'Browse instruments in Market watch, inspect candlestick or line history, and study SMA, EMA, and RSI.',
    },
    {
        step: '04',
        title: 'Practice buying and selling stocks',
        copy: 'Review every market order in two steps, or configure limit and stop-loss conditional orders.',
    },
    {
        step: '05',
        title: 'Review portfolio performance',
        copy: 'Track weighted average cost, unrealized and realized P&L, executed order history, and CSV reports.',
    },
    {
        step: '06',
        title: 'Research and test trading strategies',
        copy: 'Use Strategy Lab to evaluate risk metrics and backtest SMA crossover or RSI rules on recorded history.',
    },
];

const BEGINNER_CONCEPTS = [
    {
        title: 'What paper trading means',
        tag: 'Fundamentals',
        diagram: 'paper',
        copy: 'Paper trading lets you practice buying and selling stocks using virtual funds instead of real money. You experience order sizing, cost basis, and portfolio tracking without financial exposure.',
    },
    {
        title: 'What candlestick charts represent',
        tag: 'Chart reading',
        diagram: 'candle',
        copy: 'Each candle summarizes one time bucket: the body marks where the price opened and closed, while the thin wicks show the highest and lowest simulated prices recorded in that interval.',
    },
    {
        title: 'Why portfolio tracking matters',
        tag: 'Account clarity',
        diagram: 'portfolio',
        copy: 'Individual trades rarely tell the full story. Tracking average purchase price, cash vs. holdings allocation, and unrealized P&L shows how each position affects your whole account.',
    },
    {
        title: 'How price alerts work',
        tag: 'Monitoring',
        diagram: 'alert',
        copy: 'You pick a stock and an above-or-below price threshold. When the simulated price crosses that mark, TradeFlow records an in-app alert so you can decide whether to investigate.',
    },
    {
        title: 'What conditional orders do',
        tag: 'Order planning',
        diagram: 'conditional',
        copy: 'Instead of placing an immediate market order, you define a target condition: a limit buy at or below a price, a limit sell at or above a price, or a stop-loss sell at or below a threshold.',
    },
    {
        title: 'What strategy backtesting means',
        tag: 'Research',
        diagram: 'backtest',
        copy: 'Backtesting replays mechanical rules — such as an SMA crossover or RSI threshold — over recorded historical prices to study how the rule behaved compared with buy and hold.',
    },
];

const WHY_REASONS = [
    [
        'Learn through practical experience',
        'Move beyond textbook definitions by placing simulated trades and seeing how your portfolio responds.',
    ],
    [
        'Develop trading discipline',
        'Every market trade uses a two-step review confirmation so you verify quantity and cash impact before acting.',
    ],
    [
        'Understand financial risk',
        'Observe allocation concentration, drawdowns, and cost-basis shifts in a transparent virtual environment.',
    ],
    [
        'Evaluate trading decisions',
        'Audit executed trade history, sell-trade outcomes, and exported CSV reports to learn from past choices.',
    ],
    [
        'Explore technical analysis',
        'Combine candlestick structure with SMA 20, SMA 50, EMA 20, and RSI 14 using honest, unmanipulated bars.',
    ],
    [
        'Experiment without risking real capital',
        'Test conditional rules and historical strategy ideas freely with ₹1,00,000 in virtual INR funds.',
    ],
];

const FAQ_ITEMS = [
    [
        'What is TradeFlow?',
        'TradeFlow – Market Lab is an educational paper-trading, portfolio management, and strategy research workspace. It lets you practice simulated stock trading, monitor alerts, review analytics, and test rule-based strategies in one application.',
    ],
    [
        'Is real money involved?',
        'No. All balances and trades are 100% virtual. TradeFlow never accepts deposits, connects to bank accounts, or routes orders to a real stock exchange.',
    ],
    [
        'Are the stock prices simulated?',
        'Yes. All quotes are generated and recorded by TradeFlow’s backend simulator. Charts display observed simulated buckets — never live exchange market data.',
    ],
    [
        'How much virtual capital is provided?',
        'Each newly registered paper account starts with ₹1,00,000 in virtual INR funds.',
    ],
    [
        'Is TradeFlow suitable for beginners?',
        'Yes. You can begin with the Personal Overview and a small simulated buy order, then gradually explore candlesticks, indicators, conditional orders, analytics, and Strategy Lab at your own pace.',
    ],
    [
        'How do price alerts work?',
        'In Watchlist & alerts, you select an instrument and specify an above-or-below simulated target price. When the running simulator meets that condition, TradeFlow records an in-app notification. Alerts do not place trades or send emails or text messages.',
    ],
    [
        'What are conditional orders?',
        'Conditional orders let you define a trigger rule: limit buys trigger at or below your target, limit sells at or above your target, and stop-loss sells at or below your threshold. Execution uses the simulated price at evaluation time, which may differ from your target, and checks available cash or shares when triggered.',
    ],
    [
        'What is strategy backtesting?',
        'Strategy Lab applies rule-based strategies such as SMA crossover or RSI to recorded simulated price history and compares the simulated outcome against buy and hold. It requires enough recorded observations and does not predict future returns.',
    ],
    [
        'Does backtesting affect my account?',
        'No. Strategy research runs independently from your paper account. Running a backtest never places trades or changes your virtual cash, holdings, or order history.',
    ],
    [
        'What happens when the backend is offline?',
        'Automatic simulated price updates, WebSocket notifications, scheduled alert checks, and conditional order evaluations require the TradeFlow backend service to be running. When offline, live updates pause until the backend reconnects.',
    ],
];

function SectionMarker({ index, label }) {
    return (
        <p className="inline-flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.17em] text-action">
            <span className="text-secondary">{index}</span>
            <span className="h-px w-6 bg-action/60" aria-hidden="true" />
            <span>{label}</span>
        </p>
    );
}

export default function Landing({ onAuth, theme, toggleTheme }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const menuButton = useRef(null);

    useEffect(() => {
        if (!menuOpen) return undefined;
        const onKey = (event) => {
            if (event.key === 'Escape') {
                setMenuOpen(false);
                menuButton.current?.focus();
            }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [menuOpen]);

    const login = () => {
        setMenuOpen(false);
        onAuth('login');
    };
    const register = () => {
        setMenuOpen(false);
        onAuth('register');
    };

    return (
        <div
            id="tf-public-top"
            className="min-h-screen bg-canvas text-ink antialiased selection:bg-action/25"
        >
            <a
                href="#public-main"
                className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-action focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-action-ink"
            >
                Skip to content
            </a>

            {/* 1. Navigation Header */}
            <header className="sticky top-0 z-30 border-b border-rule bg-canvas/95 backdrop-blur-sm">
                <div className={`${CONTAINER} flex min-h-16 flex-wrap items-center justify-between gap-4 py-2.5`}>
                    <a href="#tf-public-top" className="shrink-0">
                        <Brand />
                    </a>

                    <nav
                        aria-label="Primary navigation"
                        className="hidden items-center gap-6 text-sm font-medium text-secondary lg:flex"
                    >
                        {NAVIGATION.map(([id, label]) => (
                            <a
                                key={id}
                                href={`#${id}`}
                                className="transition-colors hover:text-ink"
                            >
                                {label}
                            </a>
                        ))}
                    </nav>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={toggleTheme}
                            aria-label="Toggle theme"
                            className="grid h-10 w-10 place-items-center rounded-md border border-rule bg-panel text-secondary transition-colors hover:bg-raised hover:text-ink"
                        >
                            {theme === 'dark' ? (
                                <Sun size={18} aria-hidden="true" />
                            ) : (
                                <Moon size={18} aria-hidden="true" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={login}
                            className="hidden min-h-10 items-center justify-center rounded-md border border-rule px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-raised sm:inline-flex"
                        >
                            Sign in
                        </button>
                        <button
                            type="button"
                            onClick={register}
                            className="hidden min-h-10 items-center justify-center rounded-md bg-action px-4 py-2 text-sm font-semibold text-action-ink transition-opacity hover:opacity-90 sm:inline-flex"
                        >
                            Open account
                        </button>
                        <button
                            ref={menuButton}
                            type="button"
                            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                            aria-expanded={menuOpen}
                            aria-controls="public-menu"
                            onClick={() => setMenuOpen((value) => !value)}
                            className="grid h-10 w-10 place-items-center rounded-md border border-rule bg-panel text-ink lg:hidden"
                        >
                            {menuOpen ? (
                                <X size={19} aria-hidden="true" />
                            ) : (
                                <Menu size={19} aria-hidden="true" />
                            )}
                        </button>
                    </div>

                    <nav
                        id="public-menu"
                        aria-label="Mobile navigation"
                        hidden={!menuOpen}
                        className="basis-full border-t border-rule pb-2 pt-3 lg:hidden"
                    >
                        <div className="grid gap-1">
                            {NAVIGATION.map(([id, label]) => (
                                <a
                                    key={id}
                                    href={`#${id}`}
                                    onClick={() => setMenuOpen(false)}
                                    className="rounded-md px-3 py-2.5 text-sm font-medium text-secondary hover:bg-raised hover:text-ink"
                                >
                                    {label}
                                </a>
                            ))}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:hidden">
                            <button type="button" onClick={login} className={SECONDARY_BTN}>
                                Sign in
                            </button>
                            <button type="button" onClick={register} className={PRIMARY_BTN}>
                                Open account
                            </button>
                        </div>
                    </nav>
                </div>
            </header>

            <main id="public-main" tabIndex={-1}>
                {/* 2. Hero Section */}
                <section
                    aria-labelledby="hero-title"
                    className="border-b border-rule py-9 sm:py-12 lg:py-14"
                >
                    <div
                        className={`${CONTAINER} grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-12`}
                    >
                        <div className="min-w-0">
                            <p className={EYEBROW}>
                                Educational Paper Trading · Market Lab
                            </p>
                            <h1
                                id="hero-title"
                                className="mt-4 text-[clamp(2.2rem,4vw,3.55rem)] font-semibold leading-[1.08] tracking-tight text-ink"
                            >
                                Practice stock analysis and trading before risking real capital.
                            </h1>
                            <p className="mt-5 max-w-[52ch] text-base leading-relaxed text-secondary">
                                TradeFlow is a structured paper-trading and research workspace.
                                Analyze simulated markets with candlestick charts and indicators,
                                manage a virtual ₹1,00,000 portfolio, and backtest strategies — with
                                zero real-money exposure.
                            </p>

                            <div className="mt-7 flex flex-wrap gap-3">
                                <button type="button" onClick={register} className={PRIMARY_BTN}>
                                    Start paper trading
                                    <ArrowRight size={17} aria-hidden="true" />
                                </button>
                                <a href="#platform" className={SECONDARY_BTN}>
                                    Explore the platform
                                </a>
                            </div>

                            <div className="mt-4">
                                <BackendConnection variant="inline" />
                            </div>

                            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-rule pt-5 text-xs text-secondary">
                                <span className="inline-flex items-center gap-1.5">
                                    <ShieldCheck size={15} className="text-action" aria-hidden="true" />
                                    Virtual INR funds only
                                </span>
                                <span>No live exchange execution</span>
                                <span>Full portfolio &amp; strategy lab included</span>
                            </div>
                        </div>

                        <HeroWorkspacePreview />
                    </div>
                </section>

                {/* 3. Platform Highlights Ledger */}
                <section aria-label="Platform highlights" className="border-b border-rule bg-panel/45">
                    <div className={CONTAINER}>
                        <div className="grid divide-y divide-rule md:grid-cols-2 md:divide-y-0 lg:grid-cols-12">
                            {HIGHLIGHTS.map((item, idx) => (
                                <div
                                    key={item.code}
                                    className={`flex flex-col justify-between p-5 sm:p-6 ${
                                        item.featured
                                            ? 'bg-panel md:col-span-2 lg:col-span-4 lg:border-r lg:border-rule'
                                            : 'lg:col-span-2 lg:border-r lg:border-rule lg:last:border-r-0'
                                    } ${idx > 0 ? 'md:border-t md:border-rule lg:border-t-0' : ''} ${
                                        idx === 2 || idx === 4 ? 'md:border-l md:border-rule lg:border-l-0' : ''
                                    }`}
                                >
                                    <span className="font-mono text-[11px] font-medium text-action">
                                        {item.code}
                                    </span>
                                    <div className="mt-3">
                                        <h2
                                            className={`font-semibold tracking-tight text-ink ${
                                                item.featured ? 'text-lg' : 'text-sm'
                                            }`}
                                        >
                                            {item.title}
                                        </h2>
                                        <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                                            {item.detail}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* 4. Interactive Product Tour (#platform) */}
                <section
                    id="platform"
                    aria-labelledby="platform-title"
                    className="border-b border-rule py-16 lg:py-20"
                >
                    <div className={CONTAINER}>
                        <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr] lg:items-end">
                            <div>
                                <SectionMarker index="01" label="Interactive platform tour" />
                                <h2 id="platform-title" className={`${SECTION_TITLE} mt-3.5`}>
                                    Inspect every workflow before opening an account.
                                </h2>
                            </div>
                            <p className="max-w-[50ch] text-sm leading-relaxed text-secondary lg:justify-self-end">
                                Select a workspace area below to preview how TradeFlow connects
                                charting, order review, holdings management, alerts, analytics, and
                                strategy backtesting.
                            </p>
                        </div>

                        <ProductTour />
                    </div>
                </section>

                {/* 5. Detailed Feature Storytelling (#features) */}
                <section
                    id="features"
                    aria-labelledby="features-title"
                    className="border-b border-rule py-16 lg:py-20"
                >
                    <div className={CONTAINER}>
                        <div className="max-w-2xl">
                            <SectionMarker index="02" label="Workspace architecture" />
                            <h2 id="features-title" className={`${SECTION_TITLE} mt-3.5`}>
                                Connected tools built around paper trading.
                            </h2>
                            <p className="mt-3.5 text-sm leading-relaxed text-secondary sm:text-base">
                                Every tool inside TradeFlow works from the same simulated market
                                quotes and isolated virtual ledger.
                            </p>
                        </div>

                        {/* Band A: Asymmetric Bento — Market & Trade (hero feature) + Personal Overview & Portfolio */}
                        <div className="mt-10 grid gap-5 lg:grid-cols-12">
                            <article className="flex flex-col justify-between rounded-xl border border-rule bg-panel p-6 sm:p-8 lg:col-span-7">
                                <div>
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-action">
                                            <ChartCandlestick size={16} aria-hidden="true" />
                                            Trading workspace
                                        </span>
                                        <span className="font-mono text-[11px] text-secondary">
                                            SMA · EMA · RSI
                                        </span>
                                    </div>
                                    <h3 className="mt-4 text-2xl font-semibold tracking-tight text-ink">
                                        Market &amp; trade
                                    </h3>
                                    <p className="mt-3 max-w-[54ch] text-sm leading-relaxed text-secondary">
                                        Study simulated stocks in a three-column workspace pairing
                                        searchable Market watch, historical line and candlestick
                                        charts, SMA 20/50, EMA 20, and RSI 14 indicators alongside a
                                        guided two-step buy/sell order ticket.
                                    </p>
                                </div>

                                <div className="mt-7 grid gap-3 border-t border-rule pt-5 sm:grid-cols-3">
                                    {[
                                        ['Candles & Line', 'Observed time buckets with preserved historical gaps'],
                                        ['Technical Overlays', 'Toggle SMA 20, SMA 50, EMA 20, and below-chart RSI 14'],
                                        ['Guided Execution', 'Inline cash/share checks and server-determined fills'],
                                    ].map(([heading, desc]) => (
                                        <div key={heading} className="rounded-lg border border-rule bg-canvas/70 p-3">
                                            <strong className="block text-xs font-semibold text-ink">
                                                {heading}
                                            </strong>
                                            <span className="mt-1 block text-[11px] leading-relaxed text-secondary">
                                                {desc}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </article>

                            <div className="grid gap-5 lg:col-span-5">
                                <article className="rounded-xl border border-rule bg-panel p-6">
                                    <div className="flex items-center gap-2.5 text-action">
                                        <LayoutDashboard size={19} aria-hidden="true" />
                                        <h3 className="text-lg font-semibold text-ink">
                                            Personal Overview
                                        </h3>
                                    </div>
                                    <p className="mt-2.5 text-sm leading-relaxed text-secondary">
                                        Start every session with a clean summary of your net worth,
                                        available virtual cash, open holdings value, realized P&amp;L,
                                        and recent trading activity.
                                    </p>
                                </article>

                                <article className="rounded-xl border border-rule bg-panel p-6">
                                    <div className="flex items-center gap-2.5 text-action">
                                        <Wallet size={19} aria-hidden="true" />
                                        <h3 className="text-lg font-semibold text-ink">Portfolio</h3>
                                    </div>
                                    <p className="mt-2.5 text-sm leading-relaxed text-secondary">
                                        Manage every open holding with weighted average purchase
                                        price, cash-versus-equity allocation breakdown, and
                                        unrealized profit or loss tracking.
                                    </p>
                                </article>
                            </div>
                        </div>

                        {/* Band B: Editorial Two-Column Ledger — Trade History + Watchlist & Alerts */}
                        <div className="mt-5 grid gap-5 md:grid-cols-2">
                            <article className="flex items-start gap-4 rounded-xl border border-rule bg-canvas p-6">
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-rule bg-panel text-action">
                                    <BookOpen size={19} aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <h3 className="text-lg font-semibold text-ink">Order history</h3>
                                    <p className="mt-2 text-sm leading-relaxed text-secondary">
                                        Review your complete chronological ledger of executed buy and
                                        sell trades — including share quantities, execution prices,
                                        totals, and timestamps.
                                    </p>
                                </div>
                            </article>

                            <article className="flex items-start gap-4 rounded-xl border border-rule bg-canvas p-6">
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-rule bg-panel text-action">
                                    <Bell size={19} aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <h3 className="text-lg font-semibold text-ink">
                                        Watchlist &amp; alerts
                                    </h3>
                                    <p className="mt-2 text-sm leading-relaxed text-secondary">
                                        Maintain a personal watchlist of favorite instruments and
                                        configure above-or-below target-price alerts that trigger
                                        in-app workspace notifications when simulated quotes cross
                                        your mark.
                                    </p>
                                </div>
                            </article>
                        </div>

                        {/* Band C: Conditional Orders Rule Strip */}
                        <article className="mt-5 grid gap-6 rounded-xl border border-rule bg-panel p-6 sm:p-8 lg:grid-cols-[1fr_1.45fr] lg:items-center">
                            <div>
                                <div className="inline-flex items-center gap-2 text-xs font-semibold text-action">
                                    <ClipboardList size={16} aria-hidden="true" />
                                    Rule-based execution
                                </div>
                                <h3 className="mt-2.5 text-xl font-semibold text-ink sm:text-2xl">
                                    Conditional Orders
                                </h3>
                                <p className="mt-2.5 text-sm leading-relaxed text-secondary">
                                    Plan entries and exits ahead of price movement. Available cash
                                    and shares are checked at execution time; a target defines the
                                    trigger rather than a fixed execution price.
                                </p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-3">
                                {[
                                    ['Limit buy', 'Triggers at or below your target price'],
                                    ['Limit sell', 'Triggers at or above your target price'],
                                    ['Stop-loss', 'Triggers a sell at or below your risk threshold'],
                                ].map(([name, rule], index) => (
                                    <div
                                        key={name}
                                        className="rounded-lg border border-rule bg-canvas/80 p-4"
                                    >
                                        <span className="font-mono text-[11px] text-action">
                                            0{index + 1}
                                        </span>
                                        <h4 className="mt-2 text-sm font-semibold text-ink">
                                            {name}
                                        </h4>
                                        <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                                            {rule}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </article>

                        {/* Band D: Performance Analytics + Strategy Lab */}
                        <div className="mt-5 grid gap-5 lg:grid-cols-2">
                            <article className="relative overflow-hidden rounded-xl border border-rule bg-panel p-6 sm:p-8">
                                <div className="relative z-10">
                                    <div className="flex items-center gap-2 text-action">
                                        <ChartNoAxesCombined size={18} aria-hidden="true" />
                                        <span className="font-mono text-[11px] uppercase tracking-wider">
                                            Measure outcomes
                                        </span>
                                    </div>
                                    <h3 className="mt-3 text-xl font-semibold text-ink sm:text-2xl">
                                        Performance Analytics
                                    </h3>
                                    <p className="mt-2.5 max-w-[48ch] text-sm leading-relaxed text-secondary">
                                        Examine recorded portfolio growth, overall returns, and
                                        closed sell-trade outcomes. Export structured CSV reports to
                                        analyse your trading journal outside the platform.
                                    </p>
                                    <div className="mt-6 flex flex-wrap gap-2 text-xs font-medium text-ink">
                                        {['Portfolio growth', 'Return tracking', 'Trade outcomes', 'CSV export'].map(
                                            (chip) => (
                                                <span
                                                    key={chip}
                                                    className="rounded border border-rule bg-canvas/80 px-2.5 py-1"
                                                >
                                                    {chip}
                                                </span>
                                            )
                                        )}
                                    </div>
                                </div>
                                <AnalyticsArcMotif />
                            </article>

                            <article className="flex flex-col justify-between rounded-xl border border-rule bg-canvas p-6 sm:p-8">
                                <div>
                                    <div className="flex items-center gap-2 text-action">
                                        <FlaskConical size={18} aria-hidden="true" />
                                        <span className="font-mono text-[11px] uppercase tracking-wider">
                                            Isolated research sandbox
                                        </span>
                                    </div>
                                    <h3 className="mt-3 text-xl font-semibold text-ink sm:text-2xl">
                                        Strategy Lab
                                    </h3>
                                    <p className="mt-2.5 text-sm leading-relaxed text-secondary">
                                        Inspect historical risk metrics and backtest SMA crossover
                                        or RSI strategies against recorded simulated price history.
                                        Compare strategy results with buy and hold without altering
                                        your paper balance.
                                    </p>
                                </div>
                                <p className="mt-6 border-t border-rule pt-4 text-xs text-secondary">
                                    Backtests are educational experiments on recorded simulated
                                    history — never predictions of future performance.
                                </p>
                            </article>
                        </div>

                        {/* Band E: Simulated Market Updates Full-Width Technical Strip */}
                        <aside className="mt-5 flex flex-col gap-4 rounded-xl border border-action/35 bg-panel/70 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                            <div className="flex items-start gap-3.5">
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-action/30 bg-action/10 text-action">
                                    <Radio size={20} aria-hidden="true" />
                                </span>
                                <div>
                                    <h3 className="text-base font-semibold text-ink">
                                        Simulated Market Updates via WebSocket
                                    </h3>
                                    <p className="mt-1 max-w-[74ch] text-sm leading-relaxed text-secondary">
                                        While the backend is running, TradeFlow’s simulator records
                                        updated simulated quotes automatically and pushes WebSocket
                                        notifications to your open workspace — with REST refresh
                                        retained as a reliable recovery path.
                                    </p>
                                </div>
                            </div>
                            <span className="shrink-0 self-start rounded border border-rule bg-canvas px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-secondary sm:self-center">
                                Simulated feed · Not exchange data
                            </span>
                        </aside>
                    </div>
                </section>

                {/* 6. Learning Journey (#how-it-works) */}
                <section
                    id="how-it-works"
                    aria-labelledby="journey-title"
                    className="border-b border-rule bg-panel/35 py-16 lg:py-20"
                >
                    <div className={CONTAINER}>
                        <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr] lg:items-end">
                            <div>
                                <SectionMarker index="03" label="Learning workflow" />
                                <h2 id="journey-title" className={`${SECTION_TITLE} mt-3.5`}>
                                    Six clear steps from registration to strategy backtesting.
                                </h2>
                            </div>
                            <p className="max-w-[48ch] text-sm leading-relaxed text-secondary lg:justify-self-end">
                                Progress step by step from opening a virtual account to analyzing
                                executed orders and testing strategy rules.
                            </p>
                        </div>

                        <ol className="relative mt-12 grid gap-y-8 border-l border-rule pl-6 lg:grid-cols-3 lg:gap-x-8 lg:gap-y-10 lg:border-l-0 lg:pl-0">
                            {JOURNEY_STEPS.map((item) => (
                                <li
                                    key={item.step}
                                    className="relative lg:border-t lg:border-rule lg:pt-6"
                                >
                                    <span
                                        className="absolute -left-[31px] top-0.5 grid h-5 w-5 place-items-center rounded-full border border-action bg-canvas font-mono text-[9px] font-bold text-action lg:-top-2.5 lg:left-0"
                                        aria-hidden="true"
                                    >
                                        •
                                    </span>
                                    <div className="flex items-baseline gap-3">
                                        <span className="font-mono text-xs font-semibold text-action">
                                            STEP {item.step}
                                        </span>
                                        <h3 className="text-base font-semibold text-ink">
                                            {item.title}
                                        </h3>
                                    </div>
                                    <p className="mt-2.5 text-sm leading-relaxed text-secondary">
                                        {item.copy}
                                    </p>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                {/* 7. Beginner's Guide — Plain-Language Concepts */}
                <section
                    aria-labelledby="concepts-title"
                    className="border-b border-rule py-16 lg:py-20"
                >
                    <div className={CONTAINER}>
                        <div className="max-w-2xl">
                            <SectionMarker index="04" label="New to trading?" />
                            <h2 id="concepts-title" className={`${SECTION_TITLE} mt-3.5`}>
                                Core market concepts, explained in plain language.
                            </h2>
                            <p className="mt-3.5 text-sm leading-relaxed text-secondary sm:text-base">
                                You do not need prior brokerage experience to use TradeFlow. Here is
                                what each key concept means before you place your first paper order.
                            </p>
                        </div>

                        <div className="mt-10 grid gap-x-10 gap-y-8 border-t border-rule pt-8 md:grid-cols-2">
                            {BEGINNER_CONCEPTS.map((concept) => (
                                <article
                                    key={concept.title}
                                    className="flex flex-col justify-between border-b border-rule pb-7"
                                >
                                    <div>
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-action">
                                                {concept.tag}
                                            </span>
                                            <ConceptMiniDiagram type={concept.diagram} />
                                        </div>
                                        <h3 className="mt-3 text-base font-semibold text-ink">
                                            {concept.title}
                                        </h3>
                                        <p className="mt-2 text-sm leading-relaxed text-secondary">
                                            {concept.copy}
                                        </p>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </div>
                </section>

                {/* 8. Why TradeFlow (#about) */}
                <section
                    id="about"
                    aria-labelledby="why-title"
                    className="border-b border-rule bg-panel/35 py-16 lg:py-20"
                >
                    <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[0.95fr_1.35fr] lg:gap-14`}>
                        <div className="lg:sticky lg:top-24 lg:self-start">
                            <SectionMarker index="05" label="Why TradeFlow" />
                            <h2 id="why-title" className={`${SECTION_TITLE} mt-3.5`}>
                                Focused on repeatable study, not hype.
                            </h2>
                            <p className="mt-4 max-w-[42ch] text-sm leading-relaxed text-secondary sm:text-base">
                                TradeFlow focuses on repeatable habits — preparing a plan, checking
                                risk, and auditing outcomes — without making promises about future
                                profits or investment returns.
                            </p>
                            <div className="mt-6 rounded-lg border border-rule bg-panel p-4 text-xs leading-relaxed text-secondary">
                                <strong className="block font-semibold text-ink">
                                    Honest educational boundary
                                </strong>
                                Simulated practice builds familiarity with workflows and concepts. It
                                cannot guarantee real-market profits or replace licensed financial
                                advice.
                            </div>
                        </div>

                        <div className="divide-y divide-rule border-y border-rule">
                            {WHY_REASONS.map(([heading, copy], idx) => (
                                <div
                                    key={heading}
                                    className="grid gap-2 py-5 sm:grid-cols-[44px_minmax(0,1fr)] sm:items-baseline"
                                >
                                    <span className="font-mono text-xs text-action">
                                        0{idx + 1}
                                    </span>
                                    <div>
                                        <h3 className="text-base font-semibold text-ink">
                                            {heading}
                                        </h3>
                                        <p className="mt-1.5 text-sm leading-relaxed text-secondary">
                                            {copy}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* 9. FAQ Section (#faq) */}
                <section
                    id="faq"
                    aria-labelledby="faq-title"
                    className="border-b border-rule py-16 lg:py-20"
                >
                    <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[0.82fr_1.38fr] lg:gap-14`}>
                        <div className="lg:sticky lg:top-24 lg:self-start">
                            <SectionMarker index="06" label="Frequently asked questions" />
                            <h2 id="faq-title" className={`${SECTION_TITLE} mt-3.5`}>
                                Clear answers before you begin.
                            </h2>
                            <p className="mt-4 max-w-[34ch] text-sm leading-relaxed text-secondary">
                                Understand how simulated prices, alerts, conditional orders, and
                                strategy backtests behave inside TradeFlow.
                            </p>
                        </div>

                        <div className="divide-y divide-rule border-y border-rule">
                            {FAQ_ITEMS.map(([question, answer]) => (
                                <details key={question} className="group py-5">
                                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-ink transition-colors hover:text-action [&::-webkit-details-marker]:hidden sm:text-base">
                                        <span>{question}</span>
                                        <ChevronDown
                                            size={18}
                                            className="shrink-0 text-action transition-transform duration-200 group-open:rotate-180"
                                            aria-hidden="true"
                                        />
                                    </summary>
                                    <p className="mt-3 max-w-[68ch] pr-6 text-sm leading-relaxed text-secondary">
                                        {answer}
                                    </p>
                                </details>
                            ))}
                        </div>
                    </div>
                </section>

                {/* 10. Final CTA */}
                <section aria-labelledby="cta-title" className="py-16 lg:py-20">
                    <div className={CONTAINER}>
                        <div className="grid overflow-hidden rounded-xl border border-action/40 bg-panel lg:grid-cols-[1.3fr_0.9fr]">
                            <div className="p-7 sm:p-10 lg:p-12">
                                <p className={EYEBROW}>Paper trading workspace</p>
                                <h2 id="cta-title" className={`${SECTION_TITLE} mt-3.5`}>
                                    Open your paper account and practice with simulated INR.
                                </h2>
                                <p className="mt-4 max-w-[52ch] text-sm leading-relaxed text-secondary sm:text-base">
                                    Begin with ₹1,00,000 in virtual INR funds, explore simulated
                                    candlestick charts and technical indicators, and study every
                                    decision without real-money risk.
                                </p>
                                <div className="mt-7 flex flex-wrap gap-3">
                                    <button
                                        type="button"
                                        onClick={register}
                                        className={PRIMARY_BTN}
                                    >
                                        Open your account
                                        <ArrowUpRight size={17} aria-hidden="true" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={login}
                                        className={SECONDARY_BTN}
                                    >
                                        Sign in to workspace
                                    </button>
                                </div>
                            </div>

                            <div className="relative hidden min-h-[240px] border-l border-rule lg:block">
                                <img
                                    src={`${import.meta.env.BASE_URL}media/studio-city.jpg`}
                                    alt="Architectural skyline representing structured market study"
                                    className="h-full w-full object-cover object-center opacity-50 grayscale"
                                />
                                <div
                                    className="absolute inset-0 bg-gradient-to-r from-[var(--surface)] via-[var(--surface)]/45 to-transparent"
                                    aria-hidden="true"
                                />
                                <div className="absolute bottom-6 left-6 right-6 rounded-lg border border-rule bg-canvas/90 p-4 text-xs">
                                    <span className="font-mono text-[10px] uppercase tracking-wider text-action">
                                        Paper Account Included
                                    </span>
                                    <p className="mt-1.5 font-semibold text-ink">
                                        ₹1,00,000 virtual capital · Simulated quotes · Full analytics
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            {/* 11. Multi-Column Footer */}
            <footer className="border-t border-rule bg-panel/50">
                <div
                    className={`${CONTAINER} grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]`}
                >
                    <div>
                        <a href="#tf-public-top">
                            <Brand />
                        </a>
                        <p className="mt-4 max-w-[36ch] text-sm leading-relaxed text-secondary">
                            TradeFlow – Market Lab is an educational workspace for simulated stock
                            trading, portfolio management, and strategy research.
                        </p>
                    </div>

                    <nav aria-label="Footer navigation" className="grid content-start gap-2.5 text-sm">
                        <span className="font-mono text-[11px] uppercase tracking-widest text-secondary">
                            Explore
                        </span>
                        {NAVIGATION.map(([id, label]) => (
                            <a
                                key={id}
                                href={`#${id}`}
                                className="text-secondary transition-colors hover:text-ink"
                            >
                                {label}
                            </a>
                        ))}
                    </nav>

                    <div className="grid content-start gap-2.5 text-sm">
                        <span className="font-mono text-[11px] uppercase tracking-widest text-secondary">
                            Capabilities
                        </span>
                        {[
                            'Market & trade',
                            'Portfolio & Order history',
                            'Watchlist & alerts',
                            'Conditional orders',
                            'Performance & Strategy lab',
                        ].map((label) => (
                            <a
                                key={label}
                                href="#features"
                                className="text-secondary transition-colors hover:text-ink"
                            >
                                {label}
                            </a>
                        ))}
                    </div>

                    <div className="grid content-start justify-items-start gap-2.5 text-sm">
                        <span className="font-mono text-[11px] uppercase tracking-widest text-secondary">
                            Workspace
                        </span>
                        <button
                            type="button"
                            onClick={login}
                            className="inline-flex items-center gap-1 text-secondary transition-colors hover:text-ink"
                        >
                            <span>Sign in</span>
                            <ArrowUpRight size={14} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            onClick={register}
                            className="inline-flex items-center gap-1 font-medium text-action transition-opacity hover:opacity-85"
                        >
                            <span>Open account</span>
                            <ArrowUpRight size={14} aria-hidden="true" />
                        </button>
                    </div>
                </div>

                <div className="border-t border-rule">
                    <div
                        className={`${CONTAINER} flex flex-wrap items-center justify-between gap-3 py-5 text-xs leading-relaxed text-secondary`}
                    >
                        <span>
                            TradeFlow – Market Lab is an educational simulation. No real-money
                            trades, deposits, or exchange execution. No investment advice or
                            promised returns.
                        </span>
                        <span className="font-mono text-[10px] uppercase tracking-wider">
                            Simulated INR Environment
                        </span>
                    </div>
                </div>
            </footer>
        </div>
    );
}
