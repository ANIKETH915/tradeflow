import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';
import { Wordmark } from './parts.jsx';

export const links = [
    ['how-it-works', 'How it works'], ['markets', 'Markets'], ['tools', 'Trading tools'],
    ['portfolio', 'Portfolio'], ['strategy-lab', 'Strategy Lab'], ['faqs', 'FAQs'],
];
// Sections without their own link belong to the link before them.
const owners = { journey: 'markets', walkthrough: '' };

function useCurrentSection() {
    const [current, setCurrent] = useState('');
    useEffect(() => {
        let frame = 0;
        function measure() {
            frame = 0;
            const mark = innerHeight * .38;
            let found = '';
            for (const section of document.querySelectorAll('.lp main > section[id]')) {
                if (section.getBoundingClientRect().top <= mark) found = section.id;
            }
            if (Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2 && scrollY > 0) found = 'faqs';
            setCurrent(owners[found] ?? found);
        }
        const queue = () => { frame ||= requestAnimationFrame(measure); };
        measure();
        window.addEventListener('scroll', queue, { passive: true });
        window.addEventListener('resize', queue);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('scroll', queue);
            window.removeEventListener('resize', queue);
        };
    }, []);
    return current;
}

export default function Header({ theme, toggleTheme, login, register }) {
    const [open, setOpen] = useState(false);
    const current = useCurrentSection();
    const trigger = useRef(null);
    const header = useRef(null);
    useEffect(() => {
        if (!open) return;
        function close(event) {
            if (event.key === 'Escape') {
                setOpen(false);
                trigger.current?.focus();
            } else if (event.type !== 'keydown' && !header.current?.contains(event.target)) setOpen(false);
        }
        const events = ['keydown', 'pointerdown', 'focusin'];
        events.forEach(type => document.addEventListener(type, close));
        return () => events.forEach(type => document.removeEventListener(type, close));
    }, [open]);
    const shut = () => setOpen(false);

    return (
        <header className="lp-header" ref={header}>
            <div className="lp-wrap">
                <a className="lp-home" href="#top" aria-label="TradeFlow, back to top" onClick={shut}><Wordmark /></a>
                <nav id="lp-menu" aria-label="Main" data-open={open}>
                    {links.map(([id, label]) => (
                        <a key={id} href={'#' + id} aria-current={current === id ? 'location' : undefined} onClick={shut}>{label}</a>
                    ))}
                    <div className="lp-menu-account">
                        <button type="button" className="lp-button lp-quiet" onClick={login}>Sign in</button>
                        <button type="button" className="lp-button" onClick={register}>Get started <ArrowRight size="1.0625rem" aria-hidden="true" /></button>
                    </div>
                </nav>
                <div className="lp-header-actions">
                    <button type="button" className="lp-icon" onClick={toggleTheme}
                        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
                        {theme === 'dark' ? <Sun size="1.1875rem" /> : <Moon size="1.1875rem" />}
                    </button>
                    <button type="button" className="lp-signin" onClick={login}>Sign in</button>
                    <button type="button" className="lp-button lp-start" onClick={register}>Get started <ArrowRight size="1.0625rem" aria-hidden="true" /></button>
                    <button type="button" className="lp-icon lp-burger" ref={trigger} aria-label={open ? 'Close menu' : 'Open menu'}
                        aria-expanded={open} aria-controls="lp-menu" onClick={() => setOpen(!open)}>
                        {open ? <X size="1.375rem" /> : <Menu size="1.375rem" />}
                    </button>
                </div>
            </div>
        </header>
    );
}
