/* The indicator and strategy rules TradeFlow uses, for the landing page's sample prices. */

export function sma(values, period) {
    let sum = 0;
    return values.map((value, index) => {
        sum += value - (index >= period ? values[index - period] : 0);
        return index >= period - 1 ? sum / period : null;
    });
}

export function ema(values, period) {
    const weight = 2 / (period + 1);
    let last = null;
    const seed = sma(values, period);
    return values.map((value, index) => {
        if (index < period - 1) return null;
        last = last === null ? seed[index] : value * weight + last * (1 - weight);
        return last;
    });
}

/** Wilder's RSI: the first average is simple, later ones are smoothed. */
export function rsi(values, period = 14) {
    let gain = 0;
    let loss = 0;
    return values.map((value, index) => {
        if (!index) return null;
        const move = value - values[index - 1];
        const up = Math.max(move, 0);
        const down = Math.max(-move, 0);
        if (index <= period) {
            gain += up / period;
            loss += down / period;
            if (index < period) return null;
        } else {
            gain = (gain * (period - 1) + up) / period;
            loss = (loss * (period - 1) + down) / period;
        }
        if (!loss) return gain ? 100 : 50;
        return 100 - 100 / (1 + gain / loss);
    });
}

/**
 * Long only, whole shares, and every signal is filled at the next price.
 * `closed` lists each completed sale with the step it happened on.
 */
export function replay(prices, strategy, capital) {
    const fast = strategy === 'AVERAGE' ? sma(prices, 5) : null;
    const slow = strategy === 'AVERAGE' ? sma(prices, 20) : null;
    const strength = strategy === 'RSI' ? rsi(prices) : null;
    let cash = capital;
    let shares = 0;
    let paid = 0;
    let pending = null;
    let trend = null;
    const closed = [];
    const equity = prices.map((price, i) => {
        if (pending === 'BUY' && !shares) {
            shares = Math.floor(cash / price);
            cash -= shares * price;
            paid = price;
        } else if (pending === 'SELL' && shares) {
            cash += shares * price;
            shares = 0;
            closed.push({ at: i, won: price > paid });
        }
        pending = null;
        if (strategy === 'HOLD') {
            if (i === 0) pending = 'BUY';
        } else if (strategy === 'AVERAGE' && slow[i] !== null) {
            const relation = Math.sign(fast[i] - slow[i]);
            if (trend !== null) {
                if (trend <= 0 && relation > 0 && !shares) pending = 'BUY';
                else if (trend >= 0 && relation < 0 && shares) pending = 'SELL';
            }
            if (trend === null || relation) trend = relation;
        } else if (strategy === 'RSI' && strength[i] !== null) {
            if (strength[i] <= 30 && !shares) pending = 'BUY';
            else if (strength[i] >= 70 && shares) pending = 'SELL';
        }
        return cash + shares * price;
    });
    return { equity, closed };
}

/** Return, largest drop from a peak, and sell win rate up to and including step `at`. */
export function resultAt({ equity, closed }, at, capital) {
    let peak = capital;
    let drawdown = 0;
    for (let i = 0; i <= at; i++) {
        peak = Math.max(peak, equity[i]);
        drawdown = Math.max(drawdown, (peak - equity[i]) / peak * 100);
    }
    const sales = closed.filter(sale => sale.at <= at);
    return {
        value: equity[at],
        gain: (equity[at] - capital) / capital * 100,
        drawdown,
        sales: sales.length,
        winRate: sales.length ? sales.filter(sale => sale.won).length / sales.length * 100 : null,
    };
}
