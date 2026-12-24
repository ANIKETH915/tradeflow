package model;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class StockTest {

    @Test
    void shouldRejectZeroNegativeNaNAndInfinitePrices() {
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple", 0.0, 0.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple", -10.50, 0.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple", Double.NaN, 0.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple", Double.POSITIVE_INFINITY, 0.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple", Double.NEGATIVE_INFINITY, 0.0));

        Stock valid = new Stock("AAPL", "Apple", 150.00, 1.25);
        assertThrows(IllegalArgumentException.class, () -> valid.setCurrentPrice(0.0));
        assertThrows(IllegalArgumentException.class, () -> valid.setCurrentPrice(-5.0));
        assertThrows(IllegalArgumentException.class, () -> valid.setCurrentPrice(Double.NaN));
        assertThrows(IllegalArgumentException.class, () -> valid.setCurrentPrice(Double.POSITIVE_INFINITY));
        assertThrows(IllegalArgumentException.class, () -> valid.setDailyChangePercent(Double.NaN));
        assertThrows(IllegalArgumentException.class, () -> valid.setDailyChangePercent(Double.NEGATIVE_INFINITY));
        assertEquals(150.00, valid.getCurrentPrice());
    }

    @Test
    void shouldRoundStoredPriceToTwoDecimalPlaces() {
        Stock stock = new Stock("AAPL", "Apple", 123.456, 0.5);
        assertEquals(123.46, stock.getCurrentPrice());

        stock.setCurrentPrice(99.994);
        assertEquals(99.99, stock.getCurrentPrice());
    }

    @Test
    void shouldHandleMalformedStockRecordsSafely() {
        assertNull(Stock.fromFileString(null));
        assertNull(Stock.fromFileString("   "));
        assertNull(Stock.fromFileString("AAPL|Apple|100.00"));
        assertNull(Stock.fromFileString("AAPL|Apple|100.00|1.0|EXTRA"));
        assertNull(Stock.fromFileString("|Apple|100.00|1.0"));
        assertNull(Stock.fromFileString("AAPL||100.00|1.0"));
        assertNull(Stock.fromFileString("AAPL|Apple|not-a-number|1.0"));
        assertNull(Stock.fromFileString("AAPL|Apple|0.0|1.0"));
        assertNull(Stock.fromFileString("AAPL|Apple|-50.0|1.0"));
        assertNull(Stock.fromFileString("AAPL|Apple|NaN|1.0"));
        assertNull(Stock.fromFileString("AAPL|Apple|Infinity|1.0"));
        assertNull(Stock.fromFileString("AAPL|Apple|100.0|NaN"));

        Stock parsed = Stock.fromFileString("AAPL|Apple|18644.95|1.96");
        assertNotNull(parsed);
        assertEquals("AAPL", parsed.getSymbol());
        assertEquals("Apple", parsed.getCompany());
        assertEquals(18644.95, parsed.getCurrentPrice());
        assertEquals(1.96, parsed.getDailyChangePercent());
    }

    @Test
    void shouldRejectPipeNewlinesAndNegativeHundredPercentChange() {
        assertThrows(IllegalArgumentException.class, () -> new Stock("AA|PL", "Apple", 100.0, 0.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple|Inc", 100.0, 0.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple\nInc", 100.0, 0.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple", 100.0, -100.0));
        assertThrows(IllegalArgumentException.class, () -> new Stock("AAPL", "Apple", 100.0, -120.0));
    }
}
