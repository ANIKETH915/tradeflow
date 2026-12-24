import { useEffect, useState } from 'react';

export default function useMedia(query) {
    const [matches, setMatches] = useState(() => matchMedia(query).matches);
    useEffect(() => {
        const media = matchMedia(query);
        // A minimised window can report no width; keep the layout it had.
        const update = () => { if (window.innerWidth > 0) setMatches(media.matches); };
        update();
        media.addEventListener('change', update);
        return () => media.removeEventListener('change', update);
    }, [query]);
    return matches;
}
