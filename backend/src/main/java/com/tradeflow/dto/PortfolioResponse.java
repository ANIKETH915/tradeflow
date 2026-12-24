package com.tradeflow.dto;

import java.math.BigDecimal;
import java.util.List;

public record PortfolioResponse(BigDecimal cashBalance, BigDecimal investedAmount,
                                BigDecimal holdingsValue, BigDecimal netWorth,
                                BigDecimal realizedPnl, BigDecimal unrealizedPnl,
                                BigDecimal totalPnl, String currency, List<HoldingResponse> holdings,
                                BigDecimal availableCash, BigDecimal reservedCash,
                                BigDecimal totalReturnPercent) {}
