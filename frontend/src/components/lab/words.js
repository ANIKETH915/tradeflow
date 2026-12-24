import { inr } from '../../utils/format.js';

export const sharesText = count => `${count.toLocaleString('en-IN')} ${count === 1 ? 'share' : 'shares'}`;

/** One recorded event in plain words. */
export function describeEvent(event, strategy) {
    const buying = event.side === 'BUY';
    if (event.kind === 'fill') {
        return { title: `${buying ? 'Bought' : 'Sold'} ${sharesText(event.quantity)}`, text: `Filled at ${inr(event.price)}, the next recorded price after the signal.` };
    }
    const cause = strategy === 'BUY_HOLD' ? 'The test starts, so the strategy asks to buy.'
        : strategy === 'RSI' ? `RSI is ${event.rsi.toFixed(1)}, ${buying ? 'at or below 30' : 'at or above 70'}.`
            : `SMA 5 moved ${buying ? 'above' : 'below'} SMA 20 at ${inr(event.price)}.`;
    const after = { cash: ' There is not enough money for one share, so nothing was bought.', end: ' The period ended before the order could fill.' }[event.reason] ?? '';
    return { title: `${buying ? 'Buy' : 'Sell'} signal`, text: cause + after };
}

/** What the rule sees at one moment. */
export function readingOf(strategy, { fast, slow, rsi }, index, holding, tested) {
    const position = !tested ? '' : holding ? ` The test holds ${sharesText(holding)}.` : ' The test holds no shares.';
    if (strategy === 'BUY_HOLD') return tested ? (holding ? `Still holding ${sharesText(holding)}. This strategy never sells.` : 'No shares have been bought yet.') : 'This strategy buys once and never sells.';
    if (strategy === 'RSI') {
        if (rsi[index] === null) return 'RSI needs 15 recorded prices before it can give a signal.';
        const zone = rsi[index] <= 30 ? 'in the buy zone' : rsi[index] >= 70 ? 'in the sell zone' : 'between the two limits';
        return `RSI is ${rsi[index].toFixed(1)}, ${zone}.${position}`;
    }
    if (slow[index] === null) return 'The long average needs 20 recorded prices before a crossing can be seen.';
    return `SMA 5 is ${inr(fast[index])}, ${fast[index] > slow[index] ? 'above' : fast[index] < slow[index] ? 'below' : 'level with'} SMA 20 at ${inr(slow[index])}.${position}`;
}
