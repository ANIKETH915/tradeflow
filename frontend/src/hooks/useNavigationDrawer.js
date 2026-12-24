import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** The menu drawer: closed until asked for, and always laid over the page. */
export default function useNavigationDrawer() {
    const [open, setOpen] = useState(false);
    const trigger = useRef(null);
    const panel = useRef(null);
    const closeButton = useRef(null);
    const opener = useRef(null);

    useLayoutEffect(() => {
        if (!open) return undefined;
        const { style } = document.body;
        const previous = [style.overflow, style.paddingRight];
        // Hold the width of the scrollbar so the page behind does not shift.
        style.paddingRight = `${window.innerWidth - document.documentElement.clientWidth}px`;
        style.overflow = 'hidden';
        closeButton.current?.focus();

        function onKey(event) {
            if (event.key === 'Escape') {
                setOpen(false);
                return;
            }
            if (event.key !== 'Tab' || !panel.current) return;
            const buttons = panel.current.querySelectorAll('button:not(:disabled)');
            const first = buttons[0];
            const last = buttons[buttons.length - 1];
            const inside = panel.current.contains(document.activeElement);
            if (!inside || document.activeElement === (event.shiftKey ? first : last)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            }
        }

        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('keydown', onKey);
            [style.overflow, style.paddingRight] = previous;
            // The button that opened the menu may be hidden after a resize.
            const target = opener.current?.offsetParent ? opener.current : trigger.current;
            requestAnimationFrame(() => target?.focus({ preventScroll: true }));
        };
    }, [open]);

    const close = useCallback(() => setOpen(false), []);
    function toggle(event) {
        opener.current = event?.currentTarget ?? null;
        setOpen(current => !current);
    }

    return { open, toggle, close, trigger, panel, closeButton };
}
