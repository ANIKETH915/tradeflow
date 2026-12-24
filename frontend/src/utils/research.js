export function validCapital(value) {
    return /^[0-9]{1,8}(\.[0-9]{1,2})?$/.test(String(value))
        && Number(value) >= 1000 && Number(value) <= 10000000;
}

export function minimumSamples(strategy) {
    return { BUY_HOLD: 2, SMA_CROSSOVER: 22, RSI: 16 }[strategy] ?? null;
}
