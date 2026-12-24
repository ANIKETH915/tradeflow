package controller;

import model.Stock;
import model.Transaction;
import model.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

class FileManagerTest {

    @TempDir
    Path tempDir;

    @Test
    void shouldRejectInvalidSavedBalanceWithoutResettingUser() throws IOException {
        Files.writeString(tempDir.resolve("portfolio.txt"),
                "not-a-number\nAAPL|2|100.00\n", StandardCharsets.UTF_8);

        FileManager fileManager = new FileManager(tempDir);
        User user = new User("Tester");
        user.setBalance(50_000.00);

        IOException ex = assertThrows(IOException.class, () -> fileManager.loadPortfolio(user));
        assertTrue(ex.getMessage().contains("Invalid saved balance"));
        assertEquals(50_000.00, user.getBalance());
        assertTrue(user.getPortfolio().isEmpty());
    }

    @Test
    void shouldAvoidPartiallyApplyingMalformedPortfolioData() throws IOException {
        Files.writeString(tempDir.resolve("portfolio.txt"),
                "42000.00\nAAPL|2|150.00\nBAD_LINE\n", StandardCharsets.UTF_8);

        FileManager fileManager = new FileManager(tempDir);
        User user = new User("Tester");
        user.setBalance(75_000.00);
        user.getPortfolio().setHolding("MSFT", 4, 300.00);

        assertThrows(IOException.class, () -> fileManager.loadPortfolio(user));
        assertEquals(75_000.00, user.getBalance());
        assertEquals(4, user.getPortfolio().getQuantity("MSFT"));
        assertEquals(0, user.getPortfolio().getQuantity("AAPL"));
    }

    @Test
    void shouldLoadAndSaveValidPortfolioInIsolatedTempDir() throws IOException {
        FileManager fileManager = new FileManager(tempDir);
        User savedUser = new User("Tester");
        savedUser.setBalance(85_250.75);
        savedUser.getPortfolio().setHolding("AAPL", 3, 18097.66);

        fileManager.savePortfolio(savedUser);

        User loadedUser = new User("Tester");
        fileManager.loadPortfolio(loadedUser);

        assertEquals(85_250.75, loadedUser.getBalance());
        assertEquals(3, loadedUser.getPortfolio().getQuantity("AAPL"));
        assertEquals(18097.66, loadedUser.getPortfolio().getAveragePrice("AAPL"));
    }

    @Test
    void shouldRoundTripSaveAllAndLoadAllCleanly() throws IOException {
        FileManager fileManager = new FileManager(tempDir);
        StockMarket savedMarket = new StockMarket();
        savedMarket.setStocks(List.of(
                new Stock("AAPL", "Apple", 18500.50, 1.25),
                new Stock("MSFT", "Microsoft", 39000.00, -0.40)
        ));

        User savedUser = new User("Trader");
        Stock aapl = savedMarket.getStockBySymbol("AAPL");
        assertNotNull(aapl);
        assertTrue(savedUser.buyStock(aapl, 2));

        fileManager.saveAll(savedMarket, savedUser);

        StockMarket loadedMarket = new StockMarket();
        User loadedUser = new User("Trader");
        fileManager.loadAll(loadedMarket, loadedUser);

        assertEquals(2, loadedMarket.getStocks().size());
        assertEquals(18500.50, loadedMarket.getStockBySymbol("AAPL").getCurrentPrice());
        assertEquals(savedUser.getBalance(), loadedUser.getBalance());
        assertEquals(2, loadedUser.getPortfolio().getQuantity("AAPL"));
        assertEquals(1, loadedUser.getTransactions().size());
        assertEquals(Transaction.Type.BUY, loadedUser.getTransactions().get(0).getType());

        try (Stream<Path> files = Files.list(tempDir)) {
            assertFalse(files.anyMatch(p -> p.getFileName().toString().endsWith(".tmp")));
        }
    }

    @Test
    void shouldRejectMalformedStocksAndTransactionsOnLoad() throws IOException {
        FileManager fileManager = new FileManager(tempDir);

        Files.writeString(tempDir.resolve("stocks.txt"),
                "AAPL|Apple|100.00|1.0\nBAD|Stock|-10.0|0.5\n", StandardCharsets.UTF_8);
        IOException stockEx = assertThrows(IOException.class, fileManager::loadStocks);
        assertTrue(stockEx.getMessage().contains("Invalid stock record"));

        Files.writeString(tempDir.resolve("transactions.txt"),
                "BUY|AAPL|1|100.00|100.00|2026-07-26 20:56:32\nINVALID_TX_LINE\n",
                StandardCharsets.UTF_8);
        User user = new User("Trader");
        user.addLoadedTransaction(new Transaction(Transaction.Type.BUY, "MSFT", 1, 200.00));

        IOException txEx = assertThrows(IOException.class, () -> fileManager.loadTransactions(user));
        assertTrue(txEx.getMessage().contains("Invalid transaction record"));
        assertEquals(1, user.getTransactions().size());
        assertEquals("MSFT", user.getTransactions().get(0).getSymbol());
    }

    @Test
    void shouldPreserveExistingFileContentsWhenSerializationFailsBeforeReplacement() throws IOException {
        FileManager fileManager = new FileManager(tempDir);

        List<Stock> initialStocks = List.of(new Stock("AAPL", "Apple", 18000.00, 1.00));
        fileManager.saveStocks(initialStocks);
        String originalStocksContent = Files.readString(tempDir.resolve("stocks.txt"), StandardCharsets.UTF_8);

        List<Stock> brokenStocks = Arrays.asList(
                new Stock("MSFT", "Microsoft", 38000.00, 0.50),
                null
        );
        assertThrows(IllegalArgumentException.class, () -> fileManager.saveStocks(brokenStocks));

        assertEquals(originalStocksContent,
                Files.readString(tempDir.resolve("stocks.txt"), StandardCharsets.UTF_8));

        try (Stream<Path> files = Files.list(tempDir)) {
            assertFalse(files.anyMatch(p -> p.getFileName().toString().endsWith(".tmp")));
        }
    }

    @Test
    void shouldRejectDuplicateHoldingsAndPreserveBigDecimalAveragePrecision() throws IOException {
        FileManager fileManager = new FileManager(tempDir);
        Files.writeString(tempDir.resolve("portfolio.txt"),
                "50000.00\nAAPL|2|150.00\naapl|1|160.00\n", StandardCharsets.UTF_8);
        User rejectTarget = new User("Trader");
        IOException dupEx = assertThrows(IOException.class, () -> fileManager.loadPortfolio(rejectTarget));
        assertTrue(dupEx.getMessage().contains("Duplicate holding record"));

        Files.deleteIfExists(tempDir.resolve("portfolio.txt"));
        User saved = new User("Trader");
        Stock s = new Stock("PREC", "Precision Corp", 100.00, 0.0);
        assertTrue(saved.buyStock(s, 1));
        s.setCurrentPrice(101.00);
        assertTrue(saved.buyStock(s, 2));
        var expectedAvg = saved.getPortfolio().getAveragePriceDecimal("PREC");

        StockMarket market = new StockMarket();
        market.setStocks(List.of(s));
        fileManager.saveAll(market, saved);

        User reloaded = new User("Trader");
        fileManager.loadPortfolio(reloaded);
        assertEquals(0, expectedAvg.compareTo(reloaded.getPortfolio().getAveragePriceDecimal("PREC")));
    }

    @Test
    void shouldRollBackReplacedFilesWhenSaveAllFailsMidway() throws IOException {
        FileManager fileManager = new FileManager(tempDir);
        Stock apple = new Stock("AAPL", "Apple", 18000.00, 1.00);
        StockMarket initialMarket = new StockMarket();
        initialMarket.setStocks(List.of(apple));
        User initialUser = new User("Trader");
        assertTrue(initialUser.buyStock(apple, 1));
        fileManager.saveAll(initialMarket, initialUser);

        String originalStocks = Files.readString(tempDir.resolve("stocks.txt"), StandardCharsets.UTF_8);
        String originalPortfolio = Files.readString(tempDir.resolve("portfolio.txt"), StandardCharsets.UTF_8);
        String originalTx = Files.readString(tempDir.resolve("transactions.txt"), StandardCharsets.UTF_8);

        // Corrupt transactions entry inside a subclass to simulate failure during staging/saveAll
        User brokenUser = new User("Trader") {
            @Override
            public List<Transaction> getTransactions() {
                return Arrays.asList(new Transaction(Transaction.Type.BUY, "AAPL", 1, 18000.0), null);
            }
        };
        brokenUser.setBalance(12345.67);
        StockMarket updatedMarket = new StockMarket();
        updatedMarket.setStocks(List.of(new Stock("AAPL", "Apple", 19000.00, 5.55)));

        IOException ex = assertThrows(IOException.class, () -> fileManager.saveAll(updatedMarket, brokenUser));
        assertInstanceOf(IllegalArgumentException.class, ex.getCause());
        assertEquals(originalStocks, Files.readString(tempDir.resolve("stocks.txt"), StandardCharsets.UTF_8));
        assertEquals(originalPortfolio, Files.readString(tempDir.resolve("portfolio.txt"), StandardCharsets.UTF_8));
        assertEquals(originalTx, Files.readString(tempDir.resolve("transactions.txt"), StandardCharsets.UTF_8));
    }
}
