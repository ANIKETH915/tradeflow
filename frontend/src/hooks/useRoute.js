import { useCallback, useEffect, useState } from 'react';

const read = () => /^#\/([a-z]+)$/.exec(window.location.hash)?.[1] ?? '';

/** The page named in the address, such as `#/portfolio`. The landing page's own section links are left alone. */
export default function useRoute() {
    const [route, setRoute] = useState(read);
    useEffect(() => {
        const sync = () => setRoute(read());
        window.addEventListener('popstate', sync);
        return () => window.removeEventListener('popstate', sync);
    }, []);
    const go = useCallback((next, replace = false) => {
        if (next !== read()) {
            const address = next ? `#/${next}` : window.location.pathname + window.location.search;
            window.history[replace ? 'replaceState' : 'pushState'](null, '', address);
        }
        setRoute(next);
    }, []);
    return [route, go];
}
