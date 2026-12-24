package model;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class UserTest {

    private static final double DELTA = 0.000001;

    private User user;
    private Stock stock;

    @BeforeEach
    void setUp() {
        user = new User("Test Trader");
        stock = new Stock("TEST", "Test Company", 500.00, 0.0);
    }

    @Test
    void shouldInitializeDefaultBalance() {
        assertEquals(100_000.00, user.getBalance(), DELTA);
        assertTrue(user.getPortfolio().isEmpty());
        assertTrue(user.getTransactions().isEmpty());
    }

    @Test
    void shouldBuySharesSuccessfully() {
        assertTrue(user.buyStock(stock, 10));

        assertEquals(95_000.00, user.getBalance(), DELTA);
        assertEquals(10, user.getPortfolio().getQuantity("TEST"));
        assertEquals(500.00,
                user.getPortfolio().getAveragePrice("TEST"), DELTA);
        assertEquals(1, user.getTransactions().size());
    }

    @Test
    void shouldRejectBuyWithInsufficientBalance() {
        assertFalse(user.buyStock(stock, 201));

        assertEquals(100_000.00, user.getBalance(), DELTA);
        assertTrue(user.getPortfolio().isEmpty());
        assertTrue(user.getTransactions().isEmpty());
    }

    @Test
    void shouldRejectInvalidBuyQuantity() {
        assertFalse(user.buyStock(stock, 0));
        assertFalse(user.buyStock(stock, -5));
        assertFalse(user.buyStock(null, 1));

        assertEquals(100_000.00, user.getBalance(), DELTA);
        assertTrue(user.getTransactions().isEmpty());
    }

    @Test
    void shouldSellSharesSuccessfully() {
        assertTrue(user.buyStock(stock, 10));

        stock.setCurrentPrice(600.00);

        assertTrue(user.sellStock(stock, 5));

        assertEquals(98_000.00, user.getBalance(), DELTA);
        assertEquals(5, user.getPortfolio().getQuantity("TEST"));
        assertEquals(2, user.getTransactions().size());
    }

    @Test
    void shouldRejectSellingMoreThanOwned() {
        assertTrue(user.buyStock(stock, 5));
        assertFalse(user.sellStock(stock, 6));

        assertEquals(97_500.00, user.getBalance(), DELTA);
        assertEquals(5, user.getPortfolio().getQuantity("TEST"));
        assertEquals(1, user.getTransactions().size());
    }

    @Test
    void shouldRejectInvalidSellQuantity() {
        assertTrue(user.buyStock(stock, 5));

        assertFalse(user.sellStock(stock, 0));
        assertFalse(user.sellStock(stock, -1));
        assertFalse(user.sellStock(null, 1));

        assertEquals(5, user.getPortfolio().getQuantity("TEST"));
        assertEquals(97_500.00, user.getBalance(), DELTA);
    }

    @Test
    void shouldCalculateWeightedAveragePrice() {
        assertTrue(user.buyStock(stock, 10));

        stock.setCurrentPrice(700.00);

        assertTrue(user.buyStock(stock, 10));

        assertEquals(20, user.getPortfolio().getQuantity("TEST"));
        assertEquals(600.00,
                user.getPortfolio().getAveragePrice("TEST"), DELTA);
        assertEquals(12_000.00,
                user.getPortfolio().getInvestedAmount(), DELTA);
    }

    @Test
    void shouldCalculatePortfolioProfit() {
        assertTrue(user.buyStock(stock, 10));

        Map<String, Double> marketPrices = Map.of("TEST", 650.00);

        Portfolio portfolio = user.getPortfolio();

        assertEquals(5_000.00, portfolio.getInvestedAmount(), DELTA);
        assertEquals(6_500.00,
                portfolio.getCurrentValue(marketPrices), DELTA);
        assertEquals(1_500.00,
                portfolio.getProfitLoss(marketPrices), DELTA);
    }

    @Test
    void shouldRemoveHoldingAfterSellingAllShares() {
        assertTrue(user.buyStock(stock, 10));
        assertTrue(user.sellStock(stock, 10));

        assertTrue(user.getPortfolio().isEmpty());
        assertEquals(100_000.00, user.getBalance(), DELTA);
        assertEquals(2, user.getTransactions().size());
    }

    @Test
    void shouldPerformExactDecimalCashCalculations() {
        Stock decimalStock = new Stock("DEC", "Decimal Corp", 19.99, 0.0);
        assertTrue(user.buyStock(decimalStock, 3));
        assertEquals(99_940.03, user.getBalance(), 0.0);

        decimalStock.setCurrentPrice(20.15);
        assertTrue(user.sellStock(decimalStock, 2));
        assertEquals(99_980.33, user.getBalance(), 0.0);
    }

    @Test
    void shouldRejectNegativeAndInvalidBalances() {
        assertThrows(IllegalArgumentException.class, () -> user.setBalance(-1.00));
        assertThrows(IllegalArgumentException.class, () -> user.setBalance(Double.NaN));
        assertThrows(IllegalArgumentException.class, () -> user.setBalance(Double.POSITIVE_INFINITY));
        assertThrows(IllegalArgumentException.class, () -> user.setBalance(Double.NEGATIVE_INFINITY));
        assertEquals(100_000.00, user.getBalance(), DELTA);
    }

    @Test
    void shouldPreventQuantityOverflow() {
        user.setBalance(1_000_000_000_000.00);
        Stock cheapStock = new Stock("PENNY", "Penny Corp", 0.01, 0.0);

        assertTrue(user.buyStock(cheapStock, Integer.MAX_VALUE - 5));
        assertFalse(user.buyStock(cheapStock, 10));

        assertEquals(Integer.MAX_VALUE - 5, user.getPortfolio().getQuantity("PENNY"));
        assertThrows(ArithmeticException.class, () ->
                user.getPortfolio().addShares("PENNY", 10, 0.01));
    }

    @Test
    void shouldLeaveStateUnchangedWhenTradeRejected() {
        assertTrue(user.buyStock(stock, 10));
        double balanceAfterBuy = user.getBalance();
        int holdingsAfterBuy = user.getPortfolio().getQuantity("TEST");
        double avgAfterBuy = user.getPortfolio().getAveragePrice("TEST");
        int txCountAfterBuy = user.getTransactions().size();

        Stock expensive = new Stock("EXP", "Expensive Corp", 200_000.00, 0.0);
        assertFalse(user.buyStock(expensive, 1));
        assertFalse(user.sellStock(stock, 20));
        assertFalse(user.buyStock(null, 5));

        assertEquals(balanceAfterBuy, user.getBalance(), DELTA);
        assertEquals(holdingsAfterBuy, user.getPortfolio().getQuantity("TEST"));
        assertEquals(avgAfterBuy, user.getPortfolio().getAveragePrice("TEST"), DELTA);
        assertEquals(txCountAfterBuy, user.getTransactions().size());
    }

    @Test
    void shouldPreserveWeightedAveragePrecisionAndOnPartialSell() {
        Stock s = new Stock("PREC", "Precision Inc", 100.00, 0.0);
        assertTrue(user.buyStock(s, 1));

        s.setCurrentPrice(101.00);
        assertTrue(user.buyStock(s, 2));

        double expectedAvg = 302.00 / 3.0;
        assertEquals(expectedAvg, user.getPortfolio().getAveragePrice("PREC"), 1e-12);

        s.setCurrentPrice(110.00);
        assertTrue(user.sellStock(s, 1));
        assertEquals(2, user.getPortfolio().getQuantity("PREC"));
        assertEquals(expectedAvg, user.getPortfolio().getAveragePrice("PREC"), 1e-12);
    }

    @Test
    void shouldResetBalanceHoldingsAndActualTransactionHistory() {
        assertTrue(user.buyStock(stock, 5));
        assertFalse(user.getPortfolio().isEmpty());
        assertFalse(user.getTransactions().isEmpty());

        user.resetTradingAccount();

        assertEquals(User.INITIAL_BALANCE, user.getBalance(), DELTA);
        assertTrue(user.getPortfolio().isEmpty());
        assertTrue(user.getTransactions().isEmpty());
        assertTrue(user.getRecentTransactions().isEmpty());
    }

    @Test
    void shouldReturnReadOnlyHoldingsSnapshot() {
        assertTrue(user.buyStock(stock, 5));
        Map<String, Integer> snapshot = user.getPortfolio().getHoldings();

        assertThrows(UnsupportedOperationException.class, () -> snapshot.put("OTHER", 1));
        assertTrue(user.buyStock(stock, 3));
        assertEquals(5, snapshot.get("TEST"));
        assertEquals(8, user.getPortfolio().getQuantity("TEST"));
    }
}
