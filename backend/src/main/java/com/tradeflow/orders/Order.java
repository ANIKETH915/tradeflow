package com.tradeflow.orders;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * One conditional order as stored and as returned by the API.
 * Lifecycle: PENDING, then exactly one of FILLED, CANCELLED, REJECTED or EXPIRED.
 *
 * @param targetPrice  the trigger: the limit price, or the current stop price for stop orders
 * @param triggeredAt  when a stop-limit's stop was reached; it then rests as a limit sell
 * @param exitPlanId   shared by the two legs of an exit plan; filling one cancels the other
 * @param reservedCash cash held back while pending; zero once the order completes
 */
public record Order(UUID id, String symbol, OrderRules.Type type, int quantity, BigDecimal targetPrice,
                    String status, OffsetDateTime createdAt, OffsetDateTime completedAt, UUID tradeId,
                    BigDecimal executionPrice, String rejectionReason, BigDecimal limitPrice,
                    BigDecimal stopPrice, BigDecimal trailAmount, BigDecimal trailPercent,
                    BigDecimal highWaterPrice, OffsetDateTime triggeredAt, String timeInForce,
                    OffsetDateTime expiresAt, UUID exitPlanId, BigDecimal reservedCash,
                    int reservedQuantity) {

    boolean isPending() {
        return status.equals("PENDING");
    }

    boolean isExpired(OffsetDateTime now) {
        return expiresAt != null && !expiresAt.isAfter(now);
    }

    /** Orders that share this key share one reservation. */
    UUID reservationKey() {
        return exitPlanId == null ? id : exitPlanId;
    }

    /** The original client knows four statuses; an expired order is closest to a cancelled one. */
    Order forBasicContract() {
        return status.equals("EXPIRED") ? withStatus("CANCELLED") : this;
    }

    private Order withStatus(String value) {
        return new Order(id, symbol, type, quantity, targetPrice, value, createdAt, completedAt, tradeId,
                executionPrice, rejectionReason, limitPrice, stopPrice, trailAmount, trailPercent,
                highWaterPrice, triggeredAt, timeInForce, expiresAt, exitPlanId, reservedCash,
                reservedQuantity);
    }
}
