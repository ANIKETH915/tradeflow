package com.tradeflow.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;

public record TradeRequest(
        @NotBlank @Pattern(regexp = "[A-Za-z0-9.\\-]{1,16}") String symbol,
        @NotNull @Min(1) @Max(1000000) Integer quantity,
        /** Optional price guard: the trade is refused if the executable quote differs. */
        @DecimalMin("0.01") BigDecimal expectedPrice) {}
