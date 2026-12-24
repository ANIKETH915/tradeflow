import { useEffect, useRef, useState } from 'react';

/** Lets one card fill the screen. `expander` is the button that gets focus back. */
export default function useFullView() {
    const [full, setFull] = useState(false);
    const card = useRef(null);
    const expander = useRef(null);

    useEffect(() => {
        const element = card.current;
        const sync = () => setFull(document.fullscreenElement === element);
        document.addEventListener('fullscreenchange', sync);
        return () => document.removeEventListener('fullscreenchange', sync);
    }, []);

    useEffect(() => {
        if (!full || document.fullscreenElement) return undefined;
        // Browsers without a fullscreen mode get the same view inside the page.
        const { style } = document.body;
        const previous = style.overflow;
        style.overflow = 'hidden';
        function onKey(event) {
            if (event.key === 'Escape') setFull(false);
            if (event.key !== 'Tab') return;
            const stops = [...card.current.querySelectorAll('button:not(:disabled),select,input:not(:disabled),svg[tabindex]')];
            const edge = event.shiftKey ? stops[0] : stops.at(-1);
            if (document.activeElement === edge || !card.current.contains(document.activeElement)) {
                event.preventDefault();
                (event.shiftKey ? stops.at(-1) : stops[0]).focus();
            }
        }
        document.addEventListener('keydown', onKey);
        return () => {
            style.overflow = previous;
            document.removeEventListener('keydown', onKey);
            expander.current?.focus();
        };
    }, [full]);

    async function toggleFull() {
        if (full) {
            if (document.fullscreenElement) await document.exitFullscreen();
            else setFull(false);
            return;
        }
        try {
            await card.current.requestFullscreen();
        } catch {
            setFull(true);
        }
    }

    return { card, expander, full, toggleFull };
}
