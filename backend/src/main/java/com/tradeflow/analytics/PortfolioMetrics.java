package com.tradeflow.analytics;

import com.tradeflow.entity.PaperAccount;

import java.math.BigDecimal;
import java.math.RoundingMode;

public final class PortfolioMetrics {
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal STARTING_CAPITAL = PaperAccount.STARTING_CASH;

    private PortfolioMetrics() {
    }

    public static BigDecimal percent(BigDecimal numerator, BigDecimal denominator) {
        if (denominator.signum() <= 0) {
            return null;
        }
        return numerator.multiply(HUNDRED).divide(denominator, 2, RoundingMode.HALF_UP);
    }

    public static BigDecimal returnPercent(BigDecimal netWorth) {
        return percent(netWorth.subtract(STARTING_CAPITAL), STARTING_CAPITAL);
    }

    public static BigDecimal winRate(long wins, long sells) {
        return percent(BigDecimal.valueOf(wins), BigDecimal.valueOf(sells));
    }

    // Quote text and neutralize spreadsheet formula prefixes in untrusted strings.
    public static String csvText(String value) {
        String safe = value == null ? "" : value;
        String stripped = safe.stripLeading();
        if (!safe.isEmpty() && (Character.isWhitespace(safe.charAt(0))
                || (!stripped.isEmpty() && "=+-@".indexOf(stripped.charAt(0)) >= 0))) {
            safe = "'" + safe;
        }
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }
}
