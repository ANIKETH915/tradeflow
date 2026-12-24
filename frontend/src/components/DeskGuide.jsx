import { useRef } from 'react';
import { ArrowRight, BookOpen, X } from 'lucide-react';

/** One short guide per page: title, three things to know, then where to go next. */
const lessons = {
    overview: ['Your first trade', 'Choose a stock and look at its price chart.', 'Start with one share. You see what it costs before you confirm.', 'Come back here to see the share and the virtual cash you have left.', 'market', 'Choose a stock'],
    market: ['Read a price chart', 'A line joins the closing prices. A candle shows where the price opened and closed in one period.', 'The thin line through a candle reaches its highest and lowest recorded prices.', 'Enter a number of shares to see the cost. A market order fills at the price you review, or not at all.', 'watchlist', 'Set a price alert'],
    watchlist: ['Track a price', 'Save the stocks you want to follow.', 'Set a target price. You get one alert when the simulated price reaches it.', 'An alert never buys or sells. For that, place a conditional order.', 'conditional', 'Plan a conditional order'],
    portfolio: ['What you own', 'Your account value is your cash plus what your shares are worth now.', 'Average cost is what you paid per share for the shares you still hold.', 'An unrealized gain or loss moves with the price. Selling makes it final for the shares you sold.', 'analytics', 'See your performance'],
    analytics: ['Read your results', 'Return is how much your account has gained or lost, as a percentage.', 'Realized results come from shares you sold. Unrealized results come from shares you still hold.', 'Balances are recorded while the simulator runs, so a chart can have gaps.', 'orders', 'Look through your trades'],
    research: ['Compare strategies', 'Pick a stock and a period. Buy and hold is the one to beat.', 'Moving averages compare a short trend with a long one. RSI measures how strong recent price moves were.', 'A backtest replays recorded prices and never touches your account. The future may turn out differently.', 'market', 'Open a chart'],
    conditional: ['Set a price rule', 'A limit buy sets the most you will pay. A limit sell sets the least you will accept.', 'A stop-loss sells once the price falls to your trigger. The sale itself can be at a lower price.', 'Cash or shares are held while an order waits. Edit or cancel it to free them.', 'orders', 'See completed trades'],
    orders: ['Find a trade', 'Pick a day in the calendar, or search by company or trade ID.', 'Open a trade to see its price, its size and what it did to your cash.', 'Orders still waiting for a price are listed under Conditional Orders.', 'conditional', 'See waiting orders'],
};

export default function DeskGuide({ page, navigate }) {
    const dialog = useRef(null);
    const [title, first, second, third, target, action] = lessons[page];
    return (
        <>
            <button type="button" className="guide-toggle" onClick={() => dialog.current.showModal()}>
                <BookOpen size={16} aria-hidden="true" />Quick guide
            </button>
            <dialog ref={dialog} className="field-guide" aria-labelledby="lesson-title"
                onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
                <header>
                    <h2 id="lesson-title">{title}</h2>
                    <button type="button" className="desk-close" aria-label="Close guide" onClick={() => dialog.current.close()}><X size={18} aria-hidden="true" /></button>
                </header>
                <ol>{[first, second, third].map(step => <li key={step}>{step}</li>)}</ol>
                <button type="button" className="ov-button ov-primary" onClick={() => { dialog.current.close(); navigate(target); }}>
                    {action}<ArrowRight size={16} aria-hidden="true" />
                </button>
            </dialog>
        </>
    );
}
