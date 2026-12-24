import { useCallback, useEffect, useRef, useState } from 'react';

/** At normal speed a whole period plays in about this many seconds. */
const LENGTH = 45;

/** A position in recorded prices that can play forward. A new name or length stops it and shows the whole period. */
export default function useReplay(total, name) {
    const id = `${name}:${total}`;
    const last = Math.max(0, total - 1);
    const [state, setState] = useState({ id, index: last, playing: false });
    const [speed, setSpeed] = useState(1);
    // A different set of prices never shows the old position, not even for one frame.
    const current = state.id === id && state.index <= last ? state : { id, index: last, playing: false };
    const { index, playing } = current;
    const place = useRef(index);
    place.current = index;

    const seek = useCallback(next => setState({ id, index: Math.max(0, Math.min(last, Math.round(next))), playing: false }), [id, last]);
    const pause = useCallback(() => setState({ id, index: place.current, playing: false }), [id]);
    const play = useCallback(() => setState({ id, index: place.current >= last ? 0 : place.current, playing: last > 0 }), [id, last]);

    useEffect(() => {
        if (!playing) return undefined;
        const rate = Math.max(4, last / LENGTH) * speed / 1000;
        let exact = place.current;
        let before = performance.now();
        let drawn = before;
        let frame = requestAnimationFrame(function step(now) {
            // A tab that was in the background carries on from where it was, without a jump.
            exact = Math.min(last, exact + Math.min(100, now - before) * rate);
            before = now;
            const next = Math.floor(exact);
            if (next > place.current && now - drawn > 30) {
                drawn = now;
                setState({ id, index: next, playing: next < last });
                if (next >= last) return;
            }
            frame = requestAnimationFrame(step);
        });
        return () => cancelAnimationFrame(frame);
    }, [playing, speed, last, id]);

    return { index, playing, speed, setSpeed, seek, play, pause, last, ended: index >= last };
}
