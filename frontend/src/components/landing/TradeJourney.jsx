import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { START_CASH, rupees, rupeesExact, samplePath } from './sampleMarket.js';
import { Photo, line, scale, useSeen } from './parts.jsx';

const price = 17_850;
const track = samplePath(18_240, 60, 48, 5);

function Review() {
    return (
        <div className="lp-mini">
            <p className="lp-mini-title">Buy Apple <span>Market order</span></p>
            <dl>
                <div><dt>Quantity</dt><dd className="lp-field">1 share</dd></div>
                <div><dt>Estimated cost</dt><dd>{rupees(price)}</dd></div>
                <div><dt>Cash after</dt><dd>{rupees(START_CASH - price)}</dd></div>
            </dl>
            <p className="lp-mini-action">Review order</p>
        </div>
    );
}

function Filled() {
    return (
        <div className="lp-mini lp-filled">
            <p className="lp-mini-title"><i><Check size="0.9375rem" /></i> Order filled</p>
            <dl>
                <div><dt>Bought</dt><dd>1 AAPL</dd></div>
                <div><dt>Price paid</dt><dd>{rupeesExact(price)}</dd></div>
                <div><dt>Status</dt><dd data-tone="up">Completed</dd></div>
            </dl>
        </div>
    );
}

function Position() {
    const y = scale([...track, price], 40, 118, .1);
    const x = i => 14 + i / (track.length - 1) * 212;
    const path = line(track.map((value, i) => [x(i), y(value)]));
    const gain = track.at(-1) - price;
    return (
        <div className="lp-mini lp-position">
            <p className="lp-mini-title">1 AAPL <span data-tone="up">+{rupees(gain)}</span></p>
            <svg viewBox="0 0 240 132">
                <path d={`${path}L226 126L14 126Z`} className="lp-position-fill" />
                <line x1="14" x2="226" y1={y(price)} y2={y(price)} className="lp-position-paid" />
                <path d={path} className="lp-position-line" />
                <circle cx={x(track.length - 1)} cy={y(track.at(-1))} r="4.5" />
            </svg>
        </div>
    );
}

const steps = [
    ['Choose a stock', 'Compare the five companies and open a chart to see recent prices.',
        <Photo key="p" name="discover" widths={[480, 800]} width={800} height={589} sizes="(max-width: 1179px) 330px, 18vw" alt="A hand holding a pen beside a laptop showing a candlestick chart" />],
    ['Check the order', 'Enter a quantity to see the cost and how much cash will remain.', <Review key="r" />],
    ['Place the order', 'It fills at the price you reviewed. If the price has changed, you review it again.', <Filled key="f" />],
    ['Follow the position', 'Your unrealised profit or loss updates when the simulated price changes.', <Position key="t" />],
    ['Review the result', 'After you sell, the order history shows your realised profit or loss.',
        <Photo key="q" name="results" widths={[480, 800]} width={800} height={495} sizes="(max-width: 1179px) 330px, 18vw" alt="Hands sketching notes on paper next to a laptop with a price chart" />],
];

/** A smooth line through the centre of every picture, from one edge of the section to the other. */
function thread(stage) {
    const area = stage.getBoundingClientRect();
    const at = [...stage.querySelectorAll('.lp-step-picture')].map(node => {
        // Offsets ignore the entrance animation, so the line is right even when measured during it.
        let [left, top] = [node.offsetWidth / 2, node.offsetHeight / 2];
        for (let box = node; box && box !== stage; box = box.offsetParent) {
            left += box.offsetLeft;
            top += box.offsetTop;
        }
        return [left, top];
    });
    const points = [[0, at[0][1] + 60], ...at, [area.width, at[4][1] - 50]];
    let path = `M${points[0]}`;
    for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1];
        const [x1, y1] = points[i];
        const bend = (x1 - x0) * .5;
        path += `C${x0 + bend} ${y0} ${x1 - bend} ${y1} ${x1} ${y1}`;
    }
    return { path, width: area.width, height: area.height };
}

export default function TradeJourney() {
    const stage = useRef(null);
    const [ref, seen] = useSeen('0px 0px -25% 0px');
    const [route, setRoute] = useState(null);
    useEffect(() => {
        const observer = new ResizeObserver(() => setRoute(thread(stage.current)));
        observer.observe(stage.current);
        return () => observer.disconnect();
    }, []);

    return (
        <div className="lp-journey" ref={stage} data-seen={seen}>
            {route && (
                <svg className="lp-thread" width={route.width} height={route.height} aria-hidden="true">
                    <defs>
                        <linearGradient id="lp-thread" x1="0" x2="1">
                            <stop offset="0" stopColor="var(--green)" /><stop offset=".18" stopColor="var(--blue)" />
                            <stop offset=".72" stopColor="var(--blue)" /><stop offset="1" stopColor="var(--green)" />
                        </linearGradient>
                    </defs>
                    <path d={route.path} pathLength="1" stroke="url(#lp-thread)" />
                </svg>
            )}
            <ol className="lp-wrap" ref={ref}>
                {steps.map(([title, text, picture], i) => (
                    <li key={title} style={{ '--i': i }}>
                        <div className="lp-step-picture" aria-hidden={i > 0 && i < 4 || undefined}>{picture}</div>
                        <div className="lp-step-text">
                            <h3><span>{i + 1}.</span>{title}</h3>
                            <p>{text}</p>
                        </div>
                    </li>
                ))}
            </ol>
        </div>
    );
}
