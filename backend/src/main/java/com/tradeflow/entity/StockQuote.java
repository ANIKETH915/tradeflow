package com.tradeflow.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "stock_quotes")
public class StockQuote {
    @Id
    @Column(length = 16, nullable = false)
    private String symbol;

    @Column(name = "company_name", length = 120, nullable = false)
    private String companyName;

    @Column(nullable = false, precision = 19, scale = 2)
    private BigDecimal price;

    @Column(name = "last_change_percent", nullable = false, precision = 9, scale = 4)
    private BigDecimal lastChangePercent;

    /** Every simulated price is a multiple of this step. */
    @Column(name = "tick_size", nullable = false, insertable = false, updatable = false, precision = 19, scale = 2)
    private BigDecimal tickSize;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected StockQuote() {
    }

    public String getSymbol() { return symbol; }
    public String getCompanyName() { return companyName; }
    public BigDecimal getPrice() { return price; }
    public BigDecimal getLastChangePercent() { return lastChangePercent; }
    public BigDecimal getTickSize() { return tickSize; }
    public Instant getUpdatedAt() { return updatedAt; }
}
