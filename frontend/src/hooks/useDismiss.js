import { useEffect, useRef } from 'react';

/** Closes a small panel on Escape, or when a click or the focus lands outside it. */
export default function useDismiss(open, close, root, button) {
    const latest = useRef(close);
    latest.current = close;
    useEffect(() => {
        if (!open) return undefined;
        const outside = event => { if (!root.current?.contains(event.target)) latest.current(); };
        const escape = event => {
            if (event.key !== 'Escape') return;
            latest.current();
            button?.current?.focus();
        };
        document.addEventListener('pointerdown', outside);
        document.addEventListener('focusin', outside);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('pointerdown', outside);
            document.removeEventListener('focusin', outside);
            document.removeEventListener('keydown', escape);
        };
    }, [open, root, button]);
}
