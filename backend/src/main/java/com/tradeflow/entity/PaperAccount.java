package com.tradeflow.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "paper_accounts")
public class PaperAccount {
    public static final BigDecimal STARTING_CASH = new BigDecimal("100000.00");

    @Id
    @Column(name = "trader_id")
    private UUID traderId;
    @Column(name = "cash_balance", nullable = false, precision = 19, scale = 2)
    private BigDecimal cashBalance;
    @Version
    @Column(nullable = false)
    private Long version;

    protected PaperAccount() {}

    public PaperAccount(UUID traderId) {
        this.traderId = traderId;
        this.cashBalance = STARTING_CASH;
    }

    public BigDecimal getCashBalance() { return cashBalance; }

    public void debit(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0 || cashBalance.compareTo(amount) < 0) {
            throw new IllegalArgumentException("Invalid debit");
        }
        cashBalance = cashBalance.subtract(amount);
    }

    public void credit(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0) throw new IllegalArgumentException("Invalid credit");
        cashBalance = cashBalance.add(amount);
    }
}
