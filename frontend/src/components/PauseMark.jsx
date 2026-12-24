import { lengthOf } from '../utils/equity.js';

const moment = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const pauseText = (pause, what = 'prices', about = '') =>
    `No ${what} were recorded for ${about}${lengthOf(pause.to - pause.from)}, from ${moment.format(pause.from)} to ${moment.format(pause.to)}.`;

/** Where recording stopped for a while: a small break in the time axis under a faint line. Close marks are drawn narrower. */
export default function PauseMark({ x, room, top, bottom, title }) {
    const reach = Math.min(5, room / 2);
    const slash = at => `M${at.toFixed(1)} ${bottom + 4}l4 -9`;
    return (
        <g className="mk-pause">
            {title && <title>{title}</title>}
            {title && <rect x={x - reach} width={reach * 2} y={top} height={bottom - top + 6} />}
            <path className="mk-pause-line" d={`M${x.toFixed(1)} ${top}V${bottom - 7}`} />
            <path className="mk-pause-sign" d={room < 11 ? slash(x - 2) : slash(x - 4) + slash(x)} />
        </g>
    );
}
