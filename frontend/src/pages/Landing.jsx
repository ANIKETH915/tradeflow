import { useRef } from 'react';
import { ArrowRight, ChevronDown, History, Play, ReceiptText, TrendingUp, Wallet } from 'lucide-react';
import Header, { links } from '../components/landing/Header.jsx';
import MarketExplorer, { useLandingMarket } from '../components/landing/MarketExplorer.jsx';
import PortfolioStory from '../components/landing/PortfolioStory.jsx';
import PriceStrip from '../components/landing/PriceStrip.jsx';
import StrategyStory from '../components/landing/StrategyStory.jsx';
import ToolExplorer from '../components/landing/ToolExplorer.jsx';
import TradeJourney from '../components/landing/TradeJourney.jsx';
import Walkthrough, { LENGTH, clock } from '../components/landing/Walkthrough.jsx';
import { Heading, Photo, Reveal, Wordmark, lessMotion } from '../components/landing/parts.jsx';
// Sign-in styles are loaded from here so their place in the cascade stays unchanged.
import '../styles/exchange.css';
import '../styles/landing.css';

const photo = width => `${import.meta.env.BASE_URL}media/auth/register-${width}.webp`;

const basics = [
    [TrendingUp, 'Trade five companies at simulated prices', 'Buy and sell Apple, Microsoft, Tesla, Amazon and Google. Prices are in rupees and normally change every five minutes.'],
    [ReceiptText, 'Check an order before you place it', 'See the estimated cost, the cash you will have left and your break-even price.'],
    [History, 'Review your previous trades', 'Each buy and sell is listed with its price, total value and date. Sales also show your profit or loss.'],
    [Wallet, 'No deposit needed', 'There is no bank account or card to connect, and virtual cash can’t be withdrawn.'],
];

const questions = [
    ['Does TradeFlow use real money?', 'No. You trade with virtual cash, and your orders are never sent to a stock exchange. Any profit or loss exists only in your practice account.'],
    ['How much virtual cash do I get?', 'Every account starts with ₹1,00,000. You can’t add to it or withdraw it.'],
    ['Are the share prices real?', 'No. The companies are real, but their prices are simulated and don’t follow the actual market. A price normally changes every five minutes, by no more than half a percent at a time.'],
    ['How are orders filled?', 'A market order fills at the price you reviewed. If that price has changed, the order isn’t placed. Other orders wait and are checked each time the simulated price changes, even while you are signed out.'],
    ['Which order types are available?', 'Market, limit buy, limit sell, stop-loss, stop-limit and trailing stop. You can also link a take-profit and a stop-loss so that one cancels the other, and choose when a waiting order expires.'],
    ['What does the portfolio show?', 'Available and reserved cash, holdings, average cost, and realised and unrealised profit or loss. You can view up to 30 days of account value and download your records as CSV files.'],
    ['How does Strategy Lab work?', 'It applies Buy and Hold, a Moving Average Crossover or an RSI strategy to as many as seven days of recorded simulated prices. It doesn’t change your practice account.'],
    ['Would I get the same results in a real market?', 'No. The simulator leaves out brokerage fees, taxes and partial fills, and its prices don’t behave exactly like real ones. Use it to learn how orders and portfolios work.'],
];

export default function Landing({ onAuth, theme, toggleTheme }) {
    const player = useRef(null);
    const market = useLandingMarket();
    function open(mode) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        onAuth(mode);
    }
    const register = () => open('register');
    const login = () => open('login');
    const glide = id => document.getElementById(id).scrollIntoView({ behavior: lessMotion() ? 'instant' : 'smooth' });
    function openStock(symbol) {
        market.setSymbol(symbol);
        glide('markets');
    }
    function watch() {
        glide('walkthrough');
        player.current.play();
    }

    return (
        <div className="lp" id="top" data-look={theme}>
            <a className="lp-skip" href="#lp-main">Skip to content</a>
            <Header {...{ theme, toggleTheme, login, register }} />
            <main id="lp-main" tabIndex={-1}>
                <section className="lp-hero">
                    <Photo name="hero" widths={[960, 1600, 2400, 3200]} width={3200} height={2136} eager className="lp-hero-photo"
                        sizes="(max-width: 960px) 100vw, 62vw" alt="Two monitors showing price charts on a white desk beside a bright window" />
                    <div className="lp-wrap">
                        <div className="lp-hero-text">
                            <h1>Learn stock trading <span>with virtual money.</span></h1>
                            <p>TradeFlow is a stock market simulator. Read price charts, place buy and sell orders, and see how each trade affects your portfolio.</p>
                            <div className="lp-hero-actions">
                                <button type="button" className="lp-button lp-large" onClick={register}>Create an account <ArrowRight size="1.1875rem" aria-hidden="true" /></button>
                                <button type="button" className="lp-button lp-quiet lp-large lp-watch" onClick={watch}><Play size="1rem" fill="currentColor" aria-hidden="true" />Watch the walkthrough <small>{clock(LENGTH)}</small></button>
                            </div>
                        </div>
                        <PriceStrip market={market} onChoose={openStock} />
                    </div>
                </section>

                <section id="walkthrough">
                    <div className="lp-wrap lp-walk">
                        <Walkthrough ref={player}>
                            <Heading title="See TradeFlow in use">A silent recording of a practice account, from choosing a stock to reviewing the results. Select a part to jump to it.</Heading>
                        </Walkthrough>
                    </div>
                </section>

                <section className="lp-tint lp-squares" id="how-it-works">
                    <div className="lp-wrap">
                        <div className="lp-intro">
                            <Reveal className="lp-photo">
                                <Photo name="intro" widths={[640, 960, 1440, 1920]} width={1920} height={1371} sizes="(max-width: 760px) 92vw, 46vw" alt="A hand on a keyboard in front of two monitors with candlestick charts" />
                            </Reveal>
                            <div>
                                <Heading title="Start with ₹1,00,000 in virtual cash" />
                                <ul>
                                    {basics.map(([Icon, title, text]) => (
                                        <li key={title}><i><Icon size="1.375rem" strokeWidth={1.6} aria-hidden="true" /></i><div><h3>{title}</h3><p>{text}</p></div></li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </div>
                </section>

                <section id="markets">
                    <div className="lp-wrap">
                        <Heading center title="Read a stock’s price chart">Choose a company, then move along its chart to see the price at any point.</Heading>
                        <Reveal><MarketExplorer market={market} /></Reveal>
                    </div>
                </section>

                <section className="lp-tint" id="journey">
                    <div className="lp-wrap">
                        <Heading center title="How a trade works">An example with one Apple share, from choosing the stock to reviewing the result.</Heading>
                    </div>
                    <TradeJourney />
                </section>

                <section id="tools">
                    <div className="lp-wrap lp-tools">
                        <Heading title="Chart and order tools">Select a tool to see an example of how it works.</Heading>
                        <ToolExplorer />
                    </div>
                </section>

                <section className="lp-tint lp-squares" id="portfolio">
                    <div className="lp-wrap">
                        <Heading center title="See what you hold and how it’s performing">The portfolio lists your cash, shares and profit, and charts your account value over time.</Heading>
                        <Reveal><PortfolioStory /></Reveal>
                        <p className="lp-fine">This is an example account, not real results.</p>
                    </div>
                </section>

                <section id="strategy-lab">
                    <div className="lp-wrap lp-side">
                        <Heading label="Strategy Lab" title="Test a strategy on past prices">
                            Compare three common strategies over the same week of simulated prices. Drag the slider to see where each one stood on a given day.
                        </Heading>
                        <Reveal>
                            <StrategyStory />
                            <p className="lp-fine">Based on sample prices. Past results don’t predict future returns.</p>
                        </Reveal>
                    </div>
                </section>

                <section id="faqs">
                    <div className="lp-wrap lp-side lp-faqs">
                        <Heading title="Frequently asked questions">About prices, orders and your practice account.</Heading>
                        <div>
                            {questions.map(([question, answer], i) => (
                                <details key={question} name="lp-questions" open={i === 0}>
                                    <summary>{question}<ChevronDown size="1.25rem" aria-hidden="true" /></summary>
                                    <p>{answer}</p>
                                </details>
                            ))}
                        </div>
                    </div>
                </section>
            </main>

            <footer className="lp-tint">
                <div className="lp-close">
                    <img src={photo(2880)} srcSet={`${photo(1440)} 1440w, ${photo(2880)} 2880w`} sizes="100vw" width="2880" height="1317" alt="" loading="lazy" decoding="async" />
                    <div className="lp-wrap">
                        <h2>Open a practice account</h2>
                        <p>You need a name, an email address and a password. ₹1,00,000 in virtual cash is added when you sign up.</p>
                        <button type="button" className="lp-button lp-large" onClick={register}>Create an account <ArrowRight size="1.1875rem" aria-hidden="true" /></button>
                    </div>
                </div>
                <div className="lp-wrap">
                    <div className="lp-foot">
                        <div>
                            <a className="lp-home" href="#top" aria-label="TradeFlow, back to top"><Wordmark /></a>
                            <p>A stock market simulator for learning how trading works.</p>
                        </div>
                        <nav aria-label="Product">
                            <h3>Product</h3>
                            {links.slice(1, 5).map(([id, label]) => <a key={id} href={'#' + id}>{label}</a>)}
                        </nav>
                        <nav aria-label="Learn">
                            <h3>Learn</h3>
                            <a href="#how-it-works">How it works</a>
                            <a href="#journey">How a trade works</a>
                            <a href="#walkthrough">Video walkthrough</a>
                            <a href="#faqs">FAQs</a>
                        </nav>
                        <nav aria-label="Account">
                            <h3>Account</h3>
                            <button type="button" onClick={login}>Sign in</button>
                            <button type="button" onClick={register}>Create an account</button>
                        </nav>
                    </div>
                    <p className="lp-disclaimer">
                        TradeFlow is an educational simulator. It is not a broker and does not give financial advice. Virtual cash has no monetary value.
                        Company names and logos belong to their owners and are used only to identify the simulated stocks.
                    </p>
                </div>
            </footer>
        </div>
    );
}
