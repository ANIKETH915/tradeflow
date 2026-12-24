package model;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TransactionTest {

    @Test
    void shouldCalculateExactRoundedTransactionTotal() {
        Transaction tx = new Transaction(Transaction.Type.BUY, "AMZN", 3, 17665.35);
        assertEquals(52996.05, tx.getTotalAmount());
        assertEquals(17665.35, tx.getPricePerShare());
    }

    @Test
    void shouldRejectInvalidTransactionInputs() {
        assertThrows(NullPointerException.class, () ->
                new Transaction(null, "AAPL", 1, 100.00));
        assertThrows(IllegalArgumentException.class, () ->
                new Transaction(Transaction.Type.BUY, " ", 1, 100.00));
        assertThrows(IllegalArgumentException.class, () ->
                new Transaction(Transaction.Type.BUY, "AAPL", 0, 100.00));
        assertThrows(IllegalArgumentException.class, () ->
                new Transaction(Transaction.Type.BUY, "AAPL", 1, 0.0));
        assertThrows(IllegalArgumentException.class, () ->
                new Transaction(Transaction.Type.BUY, "AAPL", 1, Double.NaN));
    }

    @Test
    void shouldHandleMalformedTransactionRecordsSafely() {
        assertNull(Transaction.fromFileString(null));
        assertNull(Transaction.fromFileString(""));
        assertNull(Transaction.fromFileString("BUY|AAPL|2|100.0|200.0"));
        assertNull(Transaction.fromFileString("HOLD|AAPL|2|100.0|200.0|2026-07-26 20:56:32"));
        assertNull(Transaction.fromFileString("BUY||2|100.0|200.0|2026-07-26 20:56:32"));
        assertNull(Transaction.fromFileString("BUY|AAPL|-2|100.0|200.0|2026-07-26 20:56:32"));
        assertNull(Transaction.fromFileString("BUY|AAPL|2|0.0|200.0|2026-07-26 20:56:32"));
        assertNull(Transaction.fromFileString("BUY|AAPL|2|100.0|NaN|2026-07-26 20:56:32"));
        assertNull(Transaction.fromFileString("BUY|AAPL|2|100.0|200.0|invalid-date"));

        Transaction valid = Transaction.fromFileString(
                "BUY|AMZN|3|17665.35|52996.049999999996|2026-07-26 20:58:52");
        assertNotNull(valid);
        assertEquals(52996.05, valid.getTotalAmount());
    }
}
