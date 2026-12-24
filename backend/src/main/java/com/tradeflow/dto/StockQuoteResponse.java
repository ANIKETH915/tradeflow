package com.tradeflow.dto;

import com.tradeflow.entity.StockQuote;

import java.math.BigDecimal;
import java.time.Instant;

public record StockQuoteResponse(
        String symbol,
        String companyName,
        BigDecimal price,
        BigDecimal lastChangePercent,
        BigDecimal tickSize,
        String currency,
        String marketDataMode,
        Instant updatedAt
) {
    public static StockQuoteResponse from(StockQuote quote) {
        return new StockQuoteResponse(
                quote.getSymbol(), quote.getCompanyName(), quote.getPrice(),
                quote.getLastChangePercent(), quote.getTickSize(), "INR", "SIMULATED", quote.getUpdatedAt()
        );
    }
}
