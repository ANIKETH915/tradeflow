const finite = Number.isFinite;
const text = value => typeof value === 'string' && value.trim().length > 0;
const timestamp = value => text(value) && finite(Date.parse(value));
const uuid = value => text(value) && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const positive = value => finite(value) && value > 0;
const money = value => finite(value) && value >= 0;
const nullable = check => value => value === null || check(value);
const list = check => values => Array.isArray(values) && values.every(check);
const fields = schema => value =>
    value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.entries(schema).every(([key, check]) => check(value[key]));

const quote = fields({
    symbol: text, companyName: text, price: positive, lastChangePercent: finite,
});
const trader = fields({
    id: uuid, displayName: text, email: text, cashBalance: money, currency: v => v === 'INR',
});
const holding = fields({
    symbol: text, companyName: text, quantity: v => count(v) && v > 0,
    averagePrice: money, costBasis: money, currentPrice: positive,
    marketValue: money, unrealizedPnl: finite,
    availableQuantity: count, reservedQuantity: count,
});
const portfolio = fields({
    cashBalance: money, investedAmount: money, holdingsValue: money, netWorth: money,
    realizedPnl: finite, unrealizedPnl: finite, totalPnl: finite,
    currency: v => v === 'INR', holdings: list(holding),
    availableCash: money, reservedCash: money,
});
const trade = fields({
    id: uuid, symbol: text, side: v => v === 'BUY' || v === 'SELL',
    quantity: v => count(v) && v > 0, unitPrice: positive, totalAmount: positive,
    realizedPnl: finite, executedAt: timestamp,
});
const orderType = v =>
    ['LIMIT_BUY', 'LIMIT_SELL', 'STOP_LOSS', 'STOP_LIMIT', 'TRAILING_STOP'].includes(v);
const present = value => value != null;
const order = value => fields({
    id: uuid, symbol: text, type: orderType,
    quantity: v => count(v) && v > 0, targetPrice: positive,
    status: v => ['FILLED', 'PENDING', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(v),
    createdAt: timestamp, completedAt: nullable(timestamp), executionPrice: nullable(positive),
    rejectionReason: nullable(text),
    limitPrice: nullable(positive), stopPrice: nullable(positive),
    trailAmount: nullable(positive), trailPercent: nullable(positive),
    highWaterPrice: nullable(positive), triggeredAt: nullable(timestamp),
    timeInForce: v => ['GTC', 'DAY', 'GTD'].includes(v), expiresAt: nullable(timestamp),
    exitPlanId: nullable(uuid), reservedCash: money, reservedQuantity: count,
})(value) && (value.type !== 'STOP_LIMIT' || (present(value.limitPrice) && present(value.stopPrice)))
    && (value.type !== 'TRAILING_STOP'
        || present(value.trailAmount) !== present(value.trailPercent));
const exitPlan = value => fields({ id: uuid, takeProfit: order, stopLoss: order })(value) &&
    value.takeProfit.type === 'LIMIT_SELL' && value.stopLoss.type === 'STOP_LOSS' &&
    value.takeProfit.exitPlanId === value.id && value.stopLoss.exitPlanId === value.id;
const preview = fields({
    symbol: text, type: v => ['MARKET_BUY', 'MARKET_SELL'].includes(v) || orderType(v),
    quantity: v => count(v) && v > 0, currentPrice: positive, quoteUpdatedAt: timestamp,
    estimatedPrice: positive,
    priceBasis: v => ['CURRENT_QUOTE', 'LIMIT_PRICE', 'STOP_PRICE'].includes(v),
    estimatedValue: positive, executable: v => typeof v === 'boolean',
    issues: list(fields({ code: text })), maxQuantity: count,
    availableCash: money, cashAfter: finite, ownedQuantity: count, availableQuantity: count,
    quantityAfter: count, averageCostBefore: nullable(money), averageCostAfter: nullable(money),
    breakEvenPrice: nullable(money), estimatedRealizedPnl: nullable(finite),
    estimatedReturnPercent: nullable(finite), triggerDistancePercent: nullable(finite),
    allocationAfterPercent: nullable(finite),
    currency: v => v === 'INR', marketDataMode: v => v === 'SIMULATED',
});
const ranked = fields({ symbol: text, unrealizedPnl: finite, returnPercent: nullable(finite) });
const metrics = fields({
    samples: count, comparableReturns: count, volatilityPercent: nullable(finite),
    sharpePerSample: nullable(finite), maxDrawdownPercent: nullable(finite),
});

export function validIntent(value) {
    return uuid(value?.key) && ['buy', 'sell'].includes(value.side) &&
        text(value.symbol) && /^[A-Z0-9.-]{1,16}$/.test(value.symbol) &&
        count(value.quantity) && value.quantity > 0 && value.quantity <= 1_000_000 &&
        // Orders saved before price protection have no expected price.
        (value.expectedPrice === undefined || positive(value.expectedPrice));
}

export function matchesReceipt(value, intent) {
    if (!trade(value?.trade) || !money(value.cashBalance) || value.currency !== 'INR') {
        return false;
    }
    const fill = value.trade;
    return fill.side === intent.side.toUpperCase() && fill.symbol === intent.symbol &&
        fill.quantity === intent.quantity &&
        (intent.expectedPrice === undefined || fill.unitPrice === intent.expectedPrice) &&
        Math.abs(fill.totalAmount - fill.unitPrice * fill.quantity) < 0.005;
}

const validators = {
    '/auth/register': fields({ accepted: value => value === true }),
    '/auth/login': fields({
        accessToken: text, tokenType: v => v === 'Bearer',
        expiresIn: v => count(v) && v > 0, trader,
    }),
    '/auth/me': trader,
    '/market/stocks': list(value => quote(value) && timestamp(value.updatedAt)),
    '/portfolio': portfolio,
    '/trades': fields({
        items: list(trade), page: count, size: count, totalElements: count, totalPages: count,
    }),
    '/watchlist': fields({
        items: list(quote),
        alerts: list(fields({
            id: uuid, symbol: text, direction: v => ['ABOVE', 'BELOW'].includes(v),
            targetPrice: positive, createdAt: timestamp, triggeredAt: nullable(timestamp),
            acknowledgedAt: nullable(timestamp), triggeredPrice: nullable(positive),
        })),
    }),
    '/orders': fields({
        items: list(order), page: count, size: count, totalElements: count, totalPages: count,
    }),
    '/portfolio/performance': fields({
        asOf: timestamp, range: v => ['1D', '7D', '30D'].includes(v),
        day: nullable(fields({ amount: finite, percent: nullable(finite), referenceAt: timestamp })),
        maxDrawdownPercent: nullable(money),
        bestHolding: nullable(ranked), worstHolding: nullable(ranked),
        closedPositions: fields({
            total: count, wins: count, losses: count, breakeven: count, winRate: nullable(money),
            averageProfit: nullable(money), averageLoss: nullable(money),
            totalProfit: money, totalLoss: money, profitFactor: nullable(money),
        }),
        diversification: fields({
            holdings: count, largestHoldingPercent: nullable(finite),
            effectiveHoldings: nullable(positive), cashPercent: nullable(finite),
        }),
        currency: v => v === 'INR',
    }),
    '/portfolio/analytics': fields({
        current: portfolio, asOf: timestamp, range: text,
        returnPercent: finite, cashPercent: finite,
        bestRealizedSymbol: nullable(fields({ symbol: text, realizedPnl: finite })),
        allocation: list(fields({ symbol: text, marketValue: money, percent: finite })),
        history: list(fields({ capturedAt: timestamp, netWorth: money })),
        stats: fields({
            totalTrades: count, sellTrades: count, wins: count, losses: count,
            breakeven: count, winRate: nullable(finite),
        }),
    }),
    '/research/risk': fields({
        range: text, largestStockPercent: finite, metrics, score: nullable(finite),
    }),
    '/research/backtest': value => fields({
        status: v => ['COMPLETE', 'INSUFFICIENT_DATA'].includes(v),
        samples: count, startingCapital: positive, finalEquity: nullable(money),
        returnPercent: nullable(finite), benchmarkReturnPercent: nullable(finite),
        risk: value?.status === 'COMPLETE' ? metrics : nullable(metrics),
        equity: list(fields({ time: timestamp, value: money })),
        fills: list(fields({ time: timestamp, side: text, price: positive, quantity: count })),
    })(value),
};

const chart = fields({
    symbol: text, asOf: timestamp, intervalSeconds: positive,
    bars: list(fields({
        start: timestamp, open: positive, high: positive, low: positive, close: positive,
        sampleCount: count, forming: v => typeof v === 'boolean',
        sma20: nullable(finite), sma50: nullable(finite), ema20: nullable(finite),
        rsi14: nullable(finite),
    })),
});

const recorded = fields({ symbol: text, points: list(fields({ recordedAt: timestamp, price: positive })) });

export function validResponse(path, method, value, body) {
    const route = path.split('?')[0];
    if (route === '/orders/estimate/preview') {
        return preview(value) && value.symbol === body?.symbol && value.type === body.type &&
            value.quantity === body.quantity;
    }
    if (route === '/orders/exit-plans') {
        return exitPlan(value) && value.id === body?.id && value.takeProfit.symbol === body.symbol;
    }
    if (route === '/orders' && method === 'POST') {
        // A repeated request returns the order as it is now, so its editable terms may differ.
        return order(value) && value.id === body?.id && value.symbol === body.symbol &&
            value.type === body.type;
    }
    if (route.startsWith('/orders/')) return order(value) && route.split('/')[2] === value.id;
    // Without an interval the same address returns each recorded price instead of candles.
    if (route.endsWith('/history')) return new URLSearchParams(path.split('?')[1]).has('interval') ? chart(value) : recorded(value);
    if (route === '/watchlist/alerts') return uuid(value?.id);
    if (route.startsWith('/watchlist/')) return value?.ok === true;
    return validators[route] ? validators[route](value) : value != null;
}
