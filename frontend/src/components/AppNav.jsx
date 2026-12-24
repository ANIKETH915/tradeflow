import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Menu, Moon, Search, Sun, Wallet, X } from 'lucide-react';
import AlertBell from './AlertBell.jsx';
import { Finder } from './DeskTools.jsx';
import { Wordmark } from './landing/parts.jsx';
import { initialsOf, mainLinks, pages } from './navigation.js';
import useDismiss from '../hooks/useDismiss.js';
import { hidden, inr } from '../utils/format.js';

const mark = (page, key, group) => (page === key ? 'page' : group.includes(page) ? 'true' : undefined);

export function TopNav({
    page, navigate, select, stocks, trader, cash, hideBalances, watch, connection,
    theme, toggleTheme, busy, onLogout, drawer, tools,
}) {
    const [finding, setFinding] = useState(false);
    const [menu, setMenu] = useState(false);
    const dialog = useRef(null);
    const finder = useRef(null);
    const profile = useRef(null);
    const avatar = useRef(null);
    const [state, label, detail] = connection;

    useEffect(() => {
        function shortcut(event) {
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
            if (drawer.open || event.target?.closest?.('input,textarea,select,[contenteditable],dialog')
                || document.querySelector('dialog[open]')) return;
            event.preventDefault();
            setMenu(false);
            finder.current?.focus();
            setFinding(true);
        }
        document.addEventListener('keydown', shortcut);
        return () => document.removeEventListener('keydown', shortcut);
    }, [drawer.open]);

    useEffect(() => {
        if (!finding) return;
        dialog.current.showModal();
        dialog.current.querySelector('input')?.focus();
    }, [finding]);

    useDismiss(menu, () => setMenu(false), profile, avatar);

    function visit(action, value) {
        dialog.current.close();
        action(value);
    }
    const ThemeIcon = theme === 'dark' ? Sun : Moon;
    const themeName = theme === 'dark' ? 'Light theme' : 'Dark theme';

    return (
        <header className="tn" inert={drawer.open} data-tools={Boolean(tools) || undefined}>
            <div className="tn-bar">
                <button type="button" className="tn-icon" ref={drawer.trigger} aria-label="Open menu"
                    aria-controls="workspace-navigation" aria-expanded={drawer.open} onClick={drawer.toggle}>
                    <Menu aria-hidden="true" />
                </button>
                <button type="button" className="tn-logo" aria-label="TradeFlow, go to your overview" onClick={() => navigate('overview')}>
                    <Wordmark />
                </button>
                <nav className="tn-links" aria-label="Main">
                    {mainLinks.map(([key, name, , group]) => (
                        <button type="button" key={key} aria-current={mark(page, key, group)} onClick={() => navigate(key)}>{name}</button>
                    ))}
                </nav>
                {tools}
                <button type="button" ref={finder} className="tn-find" aria-haspopup="dialog"
                    aria-label="Search stocks and pages" onClick={() => setFinding(true)}>
                    <Search aria-hidden="true" /><span>Search stocks</span><kbd>Ctrl K</kbd>
                </button>
                <span className="tn-status" data-state={state} role="status" title={detail}>
                    <i aria-hidden="true" /><span>{label}</span>
                </span>
                <AlertBell watch={watch} stocks={stocks} navigate={navigate} />
                <button type="button" className="tn-icon tn-theme" aria-label={themeName} title={themeName} onClick={toggleTheme}>
                    <ThemeIcon aria-hidden="true" />
                </button>
                <div className="tn-profile" ref={profile}>
                    <button type="button" ref={avatar} aria-expanded={menu} aria-controls="profile-menu"
                        aria-label={`Your account, ${trader.displayName}`} onClick={() => setMenu(open => !open)}>
                        <span className="tn-avatar" aria-hidden="true">{initialsOf(trader.displayName)}</span>
                        <span className="tn-name">{trader.displayName}</span>
                        <ChevronDown aria-hidden="true" />
                    </button>
                    {menu && (
                        <div className="tn-menu" id="profile-menu">
                            <strong>{trader.displayName}</strong>
                            <small>{trader.email}</small>
                            <p><span>Virtual cash</span><b>{hideBalances ? hidden : inr(cash)}</b></p>
                            <button type="button" onClick={() => { setMenu(false); navigate('portfolio'); }}>
                                <Wallet aria-hidden="true" />Portfolio
                            </button>
                            <button type="button" onClick={toggleTheme}><ThemeIcon aria-hidden="true" />{themeName}</button>
                            <button type="button" disabled={busy} onClick={() => onLogout()}><LogOut aria-hidden="true" />Sign out</button>
                        </div>
                    )}
                </div>
            </div>
            <dialog className="desk-dialog" ref={dialog} aria-labelledby="finder-title" onClose={() => setFinding(false)}
                onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
                <header>
                    <h2 id="finder-title">Search</h2>
                    <button type="button" className="desk-close" aria-label="Close search" onClick={() => dialog.current.close()}><X size={18} /></button>
                </header>
                {finding && <Finder pages={pages} stocks={stocks}
                    navigate={key => visit(navigate, key)} select={symbol => visit(select, symbol)} />}
            </dialog>
        </header>
    );
}

export function NavDrawer({ page, navigate, trader, unreadAlerts, theme, toggleTheme, busy, onLogout, drawer }) {
    const groups = [...new Set(pages.map(([, , , group]) => group))];
    const ThemeIcon = theme === 'dark' ? Sun : Moon;
    return (
        <>
            <div className="nd-veil" data-open={drawer.open} onClick={drawer.close} aria-hidden="true" />
            <aside id="workspace-navigation" ref={drawer.panel} className="nd" data-open={drawer.open} inert={!drawer.open}
                role="dialog" aria-modal="true" aria-label="Menu">
                <div className="nd-top">
                    <button type="button" className="tn-icon" aria-label="Close menu" onClick={drawer.close}><Menu aria-hidden="true" /></button>
                    <Wordmark />
                    <button type="button" className="tn-icon" ref={drawer.closeButton} aria-label="Close menu" onClick={drawer.close}><X aria-hidden="true" /></button>
                </div>
                <div className="nd-body">
                    <nav aria-label="All pages">
                        {groups.map(group => (
                            <section key={group} aria-label={group}>
                                <h2>{group}</h2>
                                {pages.filter(item => item[3] === group).map(([key, label, Icon]) => (
                                    <button type="button" key={key} aria-current={page === key ? 'page' : undefined} onClick={() => navigate(key)}>
                                        <Icon aria-hidden="true" /><span>{label}</span>
                                        {key === 'watchlist' && unreadAlerts > 0 && <b aria-label={`${unreadAlerts} unread`}>{unreadAlerts}</b>}
                                    </button>
                                ))}
                            </section>
                        ))}
                    </nav>
                    <section className="nd-account" aria-label="Account">
                        <h2>Account</h2>
                        <div className="nd-person">
                            <span className="tn-avatar" aria-hidden="true">{initialsOf(trader.displayName)}</span>
                            <p><strong>{trader.displayName}</strong><small>{trader.email}</small></p>
                        </div>
                        <button type="button" onClick={toggleTheme}>
                            <ThemeIcon aria-hidden="true" /><span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
                        </button>
                        <button type="button" disabled={busy} onClick={() => onLogout()}><LogOut aria-hidden="true" /><span>Sign out</span></button>
                    </section>
                </div>
            </aside>
        </>
    );
}

export function BottomNav({ page, navigate, drawer }) {
    return (
        <nav className="bn" aria-label="Quick links" inert={drawer.open}>
            {mainLinks.map(([key, name, Icon, group]) => (
                <button type="button" key={key} aria-current={mark(page, key, group)} onClick={() => navigate(key)}>
                    <Icon aria-hidden="true" />{name}
                </button>
            ))}
            <button type="button" aria-controls="workspace-navigation" aria-expanded={drawer.open} onClick={drawer.toggle}>
                <Menu aria-hidden="true" />More
            </button>
        </nav>
    );
}
