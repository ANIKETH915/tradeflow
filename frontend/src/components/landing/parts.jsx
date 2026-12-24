import { useEffect, useRef, useState } from 'react';

export const media = name => import.meta.env.BASE_URL + 'media/landing/' + name;
export const lessMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** An element's width in 16ths of the base text size. Charts use it as their viewBox, so labels and lines grow with the text around them. */
export function useWidth(initial = 640) {
    const ref = useRef(null);
    const [width, setWidth] = useState(initial);
    useEffect(() => {
        function measure() {
            const unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
            const size = ref.current.clientWidth;
            // A hidden or minimised window can report no width; keep the last good size until it returns.
            if (size > 0) setWidth(Math.max(200, Math.floor(size / unit)));
        }
        const observer = new ResizeObserver(measure);
        observer.observe(ref.current);
        // The text size can change with the window while the box stays the same width.
        window.addEventListener('resize', measure);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, []);
    return [ref, width];
}

/** Turns true once, when the element first scrolls into view. */
export function useSeen(margin = '0px 0px -12% 0px') {
    const ref = useRef(null);
    const [seen, setSeen] = useState(false);
    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) return;
            setSeen(true);
            observer.disconnect();
        }, { rootMargin: margin });
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, [margin]);
    return [ref, seen];
}

export function Reveal({ as: Tag = 'div', className = '', children, ...rest }) {
    const [ref, seen] = useSeen();
    return <Tag ref={ref} className={'lp-reveal ' + className} data-seen={seen} {...rest}>{children}</Tag>;
}

export function Heading({ label, title, children, center = false }) {
    return (
        <Reveal className={center ? 'lp-heading lp-center' : 'lp-heading'}>
            {label && <p className="lp-label">{label}</p>}
            <h2>{title}</h2>
            {children && <p className="lp-sub">{children}</p>}
        </Reveal>
    );
}

/** `widths` lists the exported sizes; the largest WebP is the fallback. */
export function Photo({ name, widths, width, height, sizes, alt, eager = false, className }) {
    const set = type => widths.map(size => `${media(`${name}-${size}.${type}`)} ${size}w`).join(', ');
    return (
        <picture className={className}>
            <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
            <img src={media(`${name}-${widths.at(-1)}.webp`)} srcSet={set('webp')} sizes={sizes} width={width} height={height}
                alt={alt} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} decoding="async" />
        </picture>
    );
}

export function Wordmark() {
    return (
        <span className="lp-mark">
            <svg viewBox="0 0 32 32" aria-hidden="true">
                <path className="lp-mark-a" d="M17.5 3 4 14.2c-1.700 1.400-.7 4.200 1.500 4.200h7.200L20.300 5.500C21.200 3.500 19.200 1.600 17.500 3Z" />
                <path className="lp-mark-b" d="M14.500 29 28 17.800c1.700-1.400.7-4.200-1.500-4.200h-7.200L11.700 26.500c-.9 2 1.100 3.900 2.800 2.500Z" />
            </svg>
            TradeFlow
        </span>
    );
}

export const line = points => points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join('');

/** A price or value scale with a little room above and below. */
export function scale(values, top, bottom, pad = .08) {
    const low = Math.min(...values);
    const high = Math.max(...values);
    const room = (high - low || high * .01 || 1) * pad;
    const from = low - room;
    const span = high + room - from;
    const y = value => bottom - (value - from) / span * (bottom - top);
    y.ticks = count => Array.from({ length: count }, (_, i) => from + span * (i + .5) / count);
    return y;
}
