/** The step a stock's price moves in. Servers from before this was sent used five paise for every stock. */
export const tickOf = stock => (stock?.tickSize > 0 ? stock.tickSize : .05);

/** The nearest price the stock can have. */
export function toTick(value, tick = .05, round = Math.round) {
    const step = Math.round(tick * 100);
    // The small part absorbs binary rounding, so 100.05 stays 100.05 when rounding down.
    const steps = round === Math.floor ? Math.floor(value * 100 / step + 1e-6) : round(value * 100 / step);
    return (Math.max(1, steps) * step / 100).toFixed(2);
}

/** Levels further than this share of the price are named at the chart's edge instead of squeezing the candles. */
const REACH = .2;

/** The chart's price range, widened to include the levels that are near enough to be useful. */
export function levelDomain([low, high], levels, price) {
    const near = (levels ?? []).map(level => level.price)
        .filter(value => value > 0 && Math.abs(value - price) <= price * REACH);
    if (!near.length) return [low, high];
    const room = (Math.max(high, ...near) - Math.min(low, ...near)) * .07;
    return [Math.min(low, Math.min(...near) - room), Math.max(high, Math.max(...near) + room)];
}

/** A dragged price, rounded to a step that suits the visible range and that the stock can have. */
export function snapPrice(value, span, tick = .05) {
    const step = Math.max(tick, 10 ** Math.floor(Math.log10(Math.max(span, .01) / 150)));
    return toTick(Math.round(value / step) * step, tick);
}

/** Moves labels apart so none covers another, keeping their order and staying between two edges. */
export function spreadLabels(places, height, top, bottom) {
    const order = places.map((at, index) => ({ at, index })).sort((a, b) => a.at - b.at);
    order.forEach((label, index) => {
        label.at = Math.max(label.at, index ? order[index - 1].at + height : top);
    });
    for (let index = order.length - 1; index >= 0; index -= 1) {
        order[index].at = Math.min(order[index].at, index === order.length - 1 ? bottom : order[index + 1].at - height);
    }
    const placed = [];
    for (const { at, index } of order) placed[index] = at;
    return placed;
}

/** What still has to happen before a price condition is met. */
export function distanceTo(price, target, above) {
    const amount = Math.round((target - price) * 100) / 100;
    return { amount, percent: amount / price * 100, met: above ? price >= target : price <= target };
}
