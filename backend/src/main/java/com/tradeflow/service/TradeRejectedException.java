package com.tradeflow.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * A business rule stopped a trade or order before anything changed.
 * The message stays short and stable because clients match on it; detail explains the numbers.
 */
public class TradeRejectedException extends ResponseStatusException {

    public enum Code {
        INSUFFICIENT_CASH("Insufficient virtual cash"),
        INSUFFICIENT_SHARES("Insufficient shares"),
        QUOTE_STALE("Market quote is temporarily unavailable"),
        QUOTE_CHANGED("Market price changed. Review the order again."),
        AMOUNT_LIMIT("Trade amount exceeds account limits"),
        HOLDING_LIMIT("Holding exceeds account limits"),
        CASH_LIMIT("Cash balance exceeds account limits"),
        ORDER_NOT_PENDING("Order is no longer pending"),
        INVALID_EXIT_PRICES("Stop price must be below and take-profit price above the current quote"),
        INVALID_PRICE_STEP("Price must be a multiple of the stock's price step"),
        LINKED_ORDER("Linked exit orders must keep the same quantity and expiry");

        private final String message;

        Code(String message) {
            this.message = message;
        }

        public String message() {
            return message;
        }
    }

    private final Code code;
    private final String detail;

    public TradeRejectedException(Code code, String detail) {
        super(HttpStatus.CONFLICT, code.message());
        this.code = code;
        this.detail = detail;
    }

    public Code getCode() {
        return code;
    }

    public String getDetail() {
        return detail;
    }
}
