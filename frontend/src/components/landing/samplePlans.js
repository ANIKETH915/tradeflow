import { random } from './sampleMarket.js';

/** A price path through the given [step, price] points, with a little everyday noise in between. */
function route(points, seed) {
    const next = random(seed);
    const prices = [];
    for (let i = 1; i < points.length; i++) {
        const [from, start] = points[i - 1];
        const [to, end] = points[i];
        for (let step = from; step < to; step++) {
            prices.push(Math.round(start + (end - start) * (step - from) / (to - from) + (step === from ? 0 : (next() - .5) * 90)));
        }
    }
    return [...prices, points.at(-1)[1]];
}

const alert = { target: 18_200, prices: route([[0, 17_700], [9, 17_880], [18, 17_640], [30, 17_960], [38, 17_820], [48, 18_215], [54, 18_130], [60, 18_290]], 4) };
alert.hit = alert.prices.findIndex(price => price >= alert.target);

const limit = { limit: 17_500, prices: route([[0, 17_850], [8, 17_740], [18, 17_840], [26, 17_800], [36, 17_490], [46, 17_760], [52, 17_700], [60, 17_990]], 7) };
limit.hit = limit.prices.findIndex(price => price <= limit.limit);

const exit = { target: 18_300, stop: 17_650, prices: route([[0, 17_850], [8, 17_990], [16, 17_770], [30, 18_110], [38, 17_980], [50, 18_305], [60, 18_210]], 5) };
exit.hit = exit.prices.findIndex(price => price >= exit.target || price <= exit.stop);

const trail = { prices: route([[0, 17_850], [9, 18_090], [15, 17_960], [30, 18_520], [36, 18_400], [44, 18_780], [52, 18_390], [60, 18_160]], 3), stops: [] };
let peak = 0;
for (const price of trail.prices) {
    if (trail.stops.length && price <= trail.stops.at(-1)) break;
    peak = Math.max(peak, price);
    trail.stops.push(peak * .98);
}
trail.hit = trail.stops.length;
trail.stops.push(trail.stops.at(-1));

/** Made-up price paths that show how each kind of order behaves. */
export const samplePlans = { alert, limit, exit, trail };
