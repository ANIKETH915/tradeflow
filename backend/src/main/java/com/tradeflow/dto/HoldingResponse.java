package com.tradeflow.dto;

import java.math.BigDecimal;

public record HoldingResponse(String symbol, String companyName, int quantity,
                              BigDecimal averagePrice, BigDecimal costBasis, BigDecimal currentPrice,
                              BigDecimal marketValue, BigDecimal unrealizedPnl,
                              int availableQuantity, int reservedQuantity,
                              BigDecimal unrealizedReturnPercent, BigDecimal allocationPercent) {}
