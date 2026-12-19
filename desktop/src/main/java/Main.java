import controller.FileManager;
import controller.StockMarket;
import model.User;
import view.Dashboard;
import view.SplashScreen;

import javax.swing.JOptionPane;
import javax.swing.SwingUtilities;
import javax.swing.UIManager;
import java.io.IOException;

/**
 * Entry point for TradeFlow - Stock Trading Simulator.
 *
 * Bootstraps the MVC-inspired architecture:
 *   Model      -> Stock, Portfolio, Transaction, User
 *   Controller -> StockMarket, FileManager
 *   View       -> SplashScreen, Dashboard
 *
 * Data is persisted to text files under the data/ directory:
 *   stocks.txt, portfolio.txt, transactions.txt
 */
public class Main {

    public static void main(String[] args) {
        try {
            UIManager.setLookAndFeel(UIManager.getSystemLookAndFeelClassName());
        } catch (Exception ignored) {
            // Fall back to the default Swing look-and-feel
        }

        SwingUtilities.invokeLater(() -> {
            SplashScreen splash = new SplashScreen(Main::launchDashboard);
            splash.showSplash();
        });
    }

    /**
     * Loads persisted data and opens the main Dashboard window.
     * Aborts startup without overwriting saved data if loading fails.
     */
    private static void launchDashboard() {
        User user = new User("Trader");
        StockMarket market = new StockMarket();
        FileManager fileManager = new FileManager();

        try {
            fileManager.loadAll(market, user);
        } catch (IOException e) {
            JOptionPane.showMessageDialog(
                    null,
                    "Unable to load your saved trading data. Your existing data has been preserved.\n\n"
                            + "Please inspect or repair the saved data files before restarting.",
                    "TradeFlow Startup Error",
                    JOptionPane.ERROR_MESSAGE
            );
            return;
        }

        Dashboard dashboard = new Dashboard(user, market, fileManager);
        dashboard.setVisible(true);
    }
}
