import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Maximize, Pause, Play } from 'lucide-react';
import { media } from './parts.jsx';

export const LENGTH = 72.5;
const chapters = [
    [0, 'See your account'], [4.8, 'Choose a stock'], [8, 'Read the chart'], [15.6, 'Buy one share'], [22, 'Watch a price'],
    [28, 'Check the portfolio'], [31.9, 'Plan an exit'], [43.7, 'Review performance'], [52.4, 'Test a strategy'], [66.1, 'Look back at trades'],
];
export const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

/** A silent recording of the real app with a practice account. It only plays when asked. */
export default function Walkthrough({ ref, children }) {
    const video = useRef(null);
    const frame = useRef(null);
    const [playing, setPlaying] = useState(false);
    const [started, setStarted] = useState(false);
    const [failed, setFailed] = useState(false);
    const [time, setTime] = useState(0);
    const [length, setLength] = useState(LENGTH);
    const chapter = chapters.findLastIndex(([from]) => time >= from - .05);

    function play() {
        setStarted(true);
        video.current.play().catch(error => { if (error.name !== 'AbortError') setFailed(true); });
    }
    const toggle = () => (video.current.paused ? play() : video.current.pause());
    function seek(seconds) {
        video.current.currentTime = seconds;
        setTime(seconds);
        setStarted(true);
    }
    useImperativeHandle(ref, () => ({ play }));

    useEffect(() => {
        // Nobody is watching once the player has left the screen.
        const observer = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) video.current?.pause(); });
        observer.observe(frame.current);
        return () => observer.disconnect();
    }, []);

    return (
        <>
            <div className="lp-walk-text">{children}</div>
            <div className="lp-walk-list">
                <ol>
                    {chapters.map(([from, name], i) => (
                        <li key={name}>
                            <button type="button" aria-current={started && chapter === i ? 'step' : undefined} onClick={() => { seek(from + .05); play(); }}>
                                <span>{clock(from)}</span>{name}
                                <i style={{ '--at': started && chapter === i ? Math.min(1, (time - from) / ((chapters[i + 1]?.[0] ?? length) - from)) : 0 }} />
                            </button>
                        </li>
                    ))}
                </ol>
            </div>
            <div className="lp-player" ref={frame} data-playing={playing} data-started={started}>
                <video ref={video} src={media('tradeflow-tour.mp4')} poster={media('tradeflow-tour.webp')} width="1920" height="1080" muted playsInline preload="none"
                    aria-label="Silent walkthrough of TradeFlow: the account overview, a stock chart with indicators, a simulated purchase, price alerts, the portfolio, an exit plan, performance, a strategy test and the order history"
                    onClick={toggle} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)}
                    onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
                    onLoadedMetadata={event => setLength(event.currentTarget.duration)} />
                {!started && <button type="button" className="lp-big-play" onClick={play} aria-label="Play the walkthrough"><Play size="1.875rem" fill="currentColor" aria-hidden="true" /></button>}
                <div className="lp-controls">
                    <input type="range" min="0" max={length} step=".1" value={Math.min(time, length)} style={{ '--at': time / length }}
                        aria-label="Video position" aria-valuetext={`${clock(time)} of ${clock(length)}, ${chapters[Math.max(0, chapter)][1]}`}
                        onChange={event => seek(Number(event.target.value))} />
                    <div>
                        <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
                            {playing ? <Pause size="1.1875rem" fill="currentColor" /> : <Play size="1.1875rem" fill="currentColor" />}
                        </button>
                        <span className="lp-time">{clock(time)} / {clock(length)}</span>
                        <span className="lp-chapter">{chapters[Math.max(0, chapter)][1]}</span>
                        <button type="button" onClick={() => video.current.requestFullscreen?.() ?? video.current.webkitEnterFullscreen?.()} aria-label="Full screen"><Maximize size="1.125rem" /></button>
                    </div>
                </div>
                {failed && <p className="lp-player-error" role="alert">The video couldn’t be played. Check your connection and try again.</p>}
            </div>
        </>
    );
}
