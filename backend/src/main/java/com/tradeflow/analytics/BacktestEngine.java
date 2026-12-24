package com.tradeflow.analytics;

import com.tradeflow.analytics.TechnicalIndicators.IndicatorPoint;
import com.tradeflow.analytics.TechnicalIndicators.PricePoint;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Isolated, long-only simulation with whole shares and next-observation fills. */
public final class BacktestEngine {
    public enum Strategy { BUY_HOLD, SMA_CROSSOVER, RSI }

    public record Fill(Instant time, String side, long quantity, BigDecimal price) {
    }

    public record Result(String status, int samples, BigDecimal startingCapital,
                         BigDecimal finalEquity, BigDecimal returnPercent,
                         BigDecimal benchmarkReturnPercent, RiskMetrics.Metrics risk,
                         List<RiskMetrics.Point> equity, List<Fill> fills, Summary summary) {
    }

    /**
     * @param openShares      shares still held at the end, valued at the last recorded price
     * @param exposurePercent share of observations at which the strategy held stock
     */
    public record Summary(int closedTrades, int winningTrades, BigDecimal finalCash, long openShares,
                          BigDecimal exposurePercent) {
    }

    private BacktestEngine() {
    }

    public static Result run(List<PricePoint> points, Strategy strategy, BigDecimal capital) {
        if (capital.signum() <= 0) {
            throw new IllegalArgumentException("Capital must be positive");
        }
        int minimum = switch (strategy) {
            case BUY_HOLD -> 2;
            case SMA_CROSSOVER -> 22;
            case RSI -> 16;
        };
        if (points.size() < minimum) {
            return new Result("INSUFFICIENT_DATA", points.size(), capital, null, null,
                    null, null, List.of(), List.of(), null);
        }
        for (int i = 1; i < points.size(); i++) {
            if (!points.get(i).time().isAfter(points.get(i - 1).time())) {
                throw new IllegalArgumentException("Prices must be strictly ordered");
            }
        }
        Map<Instant, BigDecimal> fast = strategy == Strategy.SMA_CROSSOVER
                ? index(TechnicalIndicators.sma(points, 5)) : Map.of();
        Map<Instant, BigDecimal> slow = strategy == Strategy.SMA_CROSSOVER
                ? index(TechnicalIndicators.sma(points, 20)) : Map.of();
        Map<Instant, BigDecimal> rsi = strategy == Strategy.RSI
                ? index(TechnicalIndicators.rsi(points, 14)) : Map.of();
        BigDecimal cash = capital;
        long shares = 0;
        String pending = null;
        int closed = 0;
        int winning = 0;
        int exposed = 0;
        Integer previousRelation = null;
        List<Fill> fills = new ArrayList<>();
        List<RiskMetrics.Point> equity = new ArrayList<>();
        for (int i = 0; i < points.size(); i++) {
            PricePoint point = points.get(i);
            BigDecimal price = point.price();
            // Orders based on prior observations only. No same-sample execution.
            if ("BUY".equals(pending) && shares == 0) {
                long quantity = affordable(cash, price);
                if (quantity > 0) {
                    cash = cash.subtract(price.multiply(BigDecimal.valueOf(quantity)));
                    shares = quantity;
                    fills.add(new Fill(point.time(), "BUY", shares, price));
                }
            } else if ("SELL".equals(pending) && shares > 0) {
                cash = cash.add(price.multiply(BigDecimal.valueOf(shares)));
                closed++;
                if (price.compareTo(fills.get(fills.size() - 1).price()) > 0) {
                    winning++;
                }
                fills.add(new Fill(point.time(), "SELL", shares, price));
                shares = 0;
            }
            pending = null;
            if (shares > 0) {
                exposed++;
            }
            equity.add(new RiskMetrics.Point(point.time(),
                    cash.add(price.multiply(BigDecimal.valueOf(shares)))));
            switch (strategy) {
                case BUY_HOLD -> {
                    if (i == 0) {
                        pending = "BUY";
                    }
                }
                case SMA_CROSSOVER -> {
                    BigDecimal longAverage = slow.get(point.time());
                    if (longAverage != null) {
                        int relation = fast.get(point.time()).compareTo(longAverage);
                        if (previousRelation == null) {
                            previousRelation = relation;
                        } else {
                            // Touching exact equality (relation == 0) does not reset an active trend,
                            // preventing duplicate BUY/SELL triggers on a bounce without crossing.
                            if (previousRelation <= 0 && relation > 0 && shares == 0) {
                                pending = "BUY";
                            } else if (previousRelation >= 0 && relation < 0 && shares > 0) {
                                pending = "SELL";
                            }
                            if (relation != 0) {
                                previousRelation = relation;
                            }
                        }
                    }
                }
                case RSI -> {
                    BigDecimal value = rsi.get(point.time());
                    if (value != null) {
                        if (value.compareTo(BigDecimal.valueOf(30)) <= 0 && shares == 0) {
                            pending = "BUY";
                        } else if (value.compareTo(BigDecimal.valueOf(70)) >= 0 && shares > 0) {
                            pending = "SELL";
                        }
                    }
                }
            }
        }
        BigDecimal lastPrice = points.get(points.size() - 1).price();
        BigDecimal finalEquity = equity.get(equity.size() - 1).value();
        // Benchmark also enters at the second observation, with identical capital and rules.
        BigDecimal entry = points.get(1).price();
        long benchmarkShares = affordable(capital, entry);
        BigDecimal benchmark = capital.add(lastPrice.subtract(entry)
                .multiply(BigDecimal.valueOf(benchmarkShares)));
        return new Result("COMPLETE", points.size(), capital, finalEquity,
                returns(finalEquity, capital), returns(benchmark, capital),
                RiskMetrics.calculate(equity), List.copyOf(equity), List.copyOf(fills),
                new Summary(closed, winning, cash, shares, PortfolioMetrics.percent(
                        BigDecimal.valueOf(exposed), BigDecimal.valueOf(points.size()))));
    }

    private static long affordable(BigDecimal cash, BigDecimal price) {
        return cash.divide(price, 0, RoundingMode.DOWN).longValueExact();
    }

    private static BigDecimal returns(BigDecimal equity, BigDecimal capital) {
        return equity.subtract(capital).multiply(BigDecimal.valueOf(100))
                .divide(capital, 4, RoundingMode.HALF_UP);
    }

    private static Map<Instant, BigDecimal> index(List<IndicatorPoint> points) {
        Map<Instant, BigDecimal> result = new HashMap<>();
        for (IndicatorPoint point : points) {
            result.put(point.time(), point.value());
        }
        return result;
    }
}
