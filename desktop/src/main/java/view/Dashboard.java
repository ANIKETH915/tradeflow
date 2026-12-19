package view;

import controller.FileManager;
import controller.StockMarket;
import model.Portfolio;
import model.Stock;
import model.Transaction;
import model.User;

import javax.swing.*;
import javax.swing.border.EmptyBorder;
import javax.swing.table.DefaultTableCellRenderer;
import javax.swing.table.DefaultTableModel;
import javax.swing.table.JTableHeader;
import java.awt.*;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.time.LocalTime;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.Objects;

/**
 * Premium redesigned Dashboard for TradeFlow (Stock Trading Simulator).
 * Features a split pane layout, custom vector icons, pulsing badges,
 * dynamic theme toggle (dark mode by default), real-time estimate calculator,
 * and high-fidelity custom painted card panels, tables, and buttons.
 */
public class Dashboard extends JFrame {

    // ---- Constants ----
    private static final DateTimeFormatter MONEY_CLOCK_FMT =
            DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm:ss a");
    private static final DecimalFormat MONEY_FMT = new DecimalFormat("#,##0.00");
    private static final DecimalFormat PCT_FMT = new DecimalFormat("+0.00%;-0.00%");
    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("hh:mm:ss a");

    // ---- Fonts ----
    private static final Font FONT_TITLE = new Font("Segoe UI", Font.BOLD, 20);
    private static final Font FONT_SUBTITLE = new Font("Segoe UI", Font.PLAIN, 11);
    private static final Font FONT_SECTION = new Font("Segoe UI", Font.BOLD, 14);
    private static final Font FONT_BODY = new Font("Segoe UI", Font.PLAIN, 12);
    private static final Font FONT_BOLD = new Font("Segoe UI", Font.BOLD, 12);
    private static final Font FONT_VALUE = new Font("Segoe UI", Font.BOLD, 18);
    private static final Font FONT_CARD_TITLE = new Font("Segoe UI", Font.PLAIN, 11);
    private static final Font FONT_BUTTON = new Font("Segoe UI", Font.BOLD, 12);
    private static final Font FONT_STATUS = new Font("Segoe UI", Font.PLAIN, 11);

    // ---- Model / Controller ----
    private final User user;
    private final StockMarket market;
    private final FileManager fileManager;

    // ---- Theme State & Colors ----
    private boolean isDarkMode = true;
    private Color bgApp;
    private Color panelBg;
    private Color headerBg;
    private Color borderSoft;
    private Color shadowColor;
    private Color textDark;
    private Color textMuted;
    private Color textBullish = new Color(16, 185, 129); // Emerald
    private Color textBearish = new Color(239, 68, 68);  // Crimson
    private Color buyColor = new Color(16, 185, 129);
    private Color sellColor = new Color(239, 68, 68);
    private Color tableHeaderBg;
    private Color rowAlt;
    private Color statusBg;
    private Color selectionBg;
    private Color hoverBg;

    private Color accentBlue = new Color(59, 130, 246);
    private Color accentIndigo = new Color(99, 102, 241);
    private Color accentTeal = new Color(20, 184, 166);
    private Color accentPurple = new Color(168, 85, 247);
    private Color accentOrange = new Color(249, 115, 22);

    // ---- UI Component References ----
    private JPanel headerPanel;
    private JLabel titleLabel;
    private JLabel subtitleLabel;
    private JLabel userLabel;
    private JLabel timeLabel;

    private JLabel balanceLabel;
    private JLabel investedLabel;
    private JLabel currentValueLabel;
    private JLabel profitLossLabel;
    private JLabel todayProfitLabel;
    private JLabel returnPctLabel;

    private TrendBadge balanceTrend;
    private TrendBadge investedTrend;
    private TrendBadge currentValueTrend;
    private TrendBadge profitLossTrend;
    private TrendBadge todayProfitTrend;
    private TrendBadge returnPctTrend;

    private DefaultTableModel marketTableModel;
    private JTable marketTable;
    private JScrollPane marketScroll;

    private JLabel orderStockSymbol;
    private JLabel orderStockName;
    private JLabel orderStockPrice;
    private JTextField quantityField;
    private JLabel estimateLabel;
    private JLabel errorLabel;

    private DefaultTableModel holdingsTableModel;
    private JTable holdingsTable;
    private JScrollPane holdingsScroll;

    private DefaultTableModel historyTableModel;
    private JTable historyTable;
    private JScrollPane historyScroll;

    private JPanel statusBarPanel;
    private JLabel statusMarketLabel;
    private JLabel statusRefreshLabel;
    private JLabel statusSelectedLabel;
    private JLabel statusPortfolioValueLabel;
    private PulsingBadge statusBadge;
    private Timer headerClockTimer;
    private RoundedButton q5Btn;
    private RoundedButton q10Btn;
    private RoundedButton q50Btn;
    private RoundedButton maxBtn;

    private String lastRefreshTime = "—";
    private final Map<JTable, Integer> hoveredTableRows = new HashMap<>();

    public Dashboard(User user, StockMarket market, FileManager fileManager) {
        this.user = user;
        this.market = market;
        this.fileManager = fileManager;

        setTitle("TradeFlow - Stock Trading Simulator");
        setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        setMinimumSize(new Dimension(1100, 780));
        setSize(1240, 855);
        setLocationRelativeTo(null);

        updateThemeColors();

        JPanel root = new JPanel(new BorderLayout());
        root.setBackground(bgApp);
        setContentPane(root);

        // Build main structure
        root.add(buildHeader(), BorderLayout.NORTH);
        root.add(buildContent(), BorderLayout.CENTER);
        root.add(buildStatusBar(), BorderLayout.SOUTH);

        // Window listener to persist data on exit
        addWindowListener(new java.awt.event.WindowAdapter() {
            @Override
            public void windowClosing(java.awt.event.WindowEvent e) {
                persistData();
                stopTimers();
            }

            @Override
            public void windowClosed(java.awt.event.WindowEvent e) {
                stopTimers();
            }
        });

        // Initialize state
        lastRefreshTime = LocalTime.now().format(TIME_FMT);
        refreshAllViews();
        applyThemeToComponents();
    }

    private void updateThemeColors() {
        if (isDarkMode) {
            bgApp = new Color(11, 15, 26);
            panelBg = new Color(17, 23, 41);
            headerBg = new Color(17, 23, 41);
            borderSoft = new Color(30, 41, 59);
            shadowColor = new Color(0, 0, 0, 50);
            textDark = new Color(248, 250, 252);
            textMuted = new Color(148, 163, 184);
            tableHeaderBg = new Color(28, 35, 54);
            rowAlt = new Color(22, 28, 46);
            statusBg = new Color(17, 23, 41);
            selectionBg = new Color(38, 48, 72);
            hoverBg = new Color(30, 41, 59);
        } else {
            bgApp = new Color(243, 244, 246);
            panelBg = Color.WHITE;
            headerBg = Color.WHITE;
            borderSoft = new Color(229, 231, 235);
            shadowColor = new Color(15, 23, 42, 20);
            textDark = new Color(17, 24, 39);
            textMuted = new Color(107, 114, 128);
            tableHeaderBg = new Color(241, 245, 249);
            rowAlt = new Color(249, 250, 251);
            statusBg = new Color(241, 245, 249);
            selectionBg = new Color(219, 234, 254);
            hoverBg = new Color(243, 244, 246);
        }
    }

    // =========================================================================
    // UI Layout Construction
    // =========================================================================

    private JPanel buildHeader() {
        headerPanel = new JPanel(new BorderLayout());
        headerPanel.setBackground(headerBg);
        headerPanel.setBorder(BorderFactory.createMatteBorder(0, 0, 1, 0, borderSoft));
        headerPanel.setPreferredSize(new Dimension(0, 68));

        // Left Brand Header
        JPanel leftBrand = new JPanel(new FlowLayout(FlowLayout.LEFT, 16, 0));
        leftBrand.setOpaque(false);

        // Logo
        JPanel logoPanel = new JPanel() {
            @Override
            protected void paintComponent(Graphics g) {
                super.paintComponent(g);
                Graphics2D g2 = (Graphics2D) g.create();
                g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                // Draw logo
                g2.setColor(accentIndigo);
                g2.fillRoundRect(0, 0, getWidth(), getHeight(), 10, 10);

                g2.setColor(Color.WHITE);
                g2.setStroke(new BasicStroke(2.0f));
                // Trend Line
                g2.drawLine(8, 22, 14, 15);
                g2.drawLine(14, 15, 18, 19);
                g2.drawLine(18, 19, 24, 10);
                // Arrow
                g2.drawLine(20, 10, 24, 10);
                g2.drawLine(24, 14, 24, 10);
                g2.dispose();
            }
        };
        logoPanel.setPreferredSize(new Dimension(32, 32));
        logoPanel.setOpaque(false);

        JPanel textBrand = new JPanel(new GridLayout(2, 1, 0, 0));
        textBrand.setOpaque(false);

        titleLabel = new JLabel("TradeFlow");
        titleLabel.setFont(FONT_TITLE);
        titleLabel.setForeground(isDarkMode ? Color.WHITE : textDark);

        subtitleLabel = new JLabel("Stock Trading Simulator");
        subtitleLabel.setFont(FONT_SUBTITLE);
        subtitleLabel.setForeground(textMuted);
        subtitleLabel.putClientProperty("tf.role", "muted");
        titleLabel.putClientProperty("tf.role", "title");

        textBrand.add(titleLabel);
        textBrand.add(subtitleLabel);

        leftBrand.add(logoPanel);
        leftBrand.add(textBrand);

        // Right Info and Actions
        JPanel rightPanel = new JPanel(new FlowLayout(FlowLayout.RIGHT, 20, 0));
        rightPanel.setOpaque(false);

        // Market Status Pulsing Badge
        statusBadge = new PulsingBadge();

        // Date and Time
        timeLabel = new JLabel("—");
        timeLabel.setFont(FONT_BODY);
        timeLabel.setForeground(textMuted);
        timeLabel.putClientProperty("tf.role", "muted");
        headerClockTimer = new Timer(1000, e -> {
            timeLabel.setText(LocalDateTime.now().format(MONEY_CLOCK_FMT));
        });
        headerClockTimer.start();

        // User Avatar and Name
        JPanel userBadge = new JPanel(new FlowLayout(FlowLayout.LEFT, 10, 0));
        userBadge.setOpaque(false);

        JPanel avatar = new JPanel() {
            @Override
            protected void paintComponent(Graphics g) {
                super.paintComponent(g);
                Graphics2D g2 = (Graphics2D) g.create();
                g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                g2.setColor(accentBlue);
                g2.fillOval(0, 0, getWidth(), getHeight());

                g2.setColor(Color.WHITE);
                g2.setFont(FONT_BOLD);
                String initial = user.getName().substring(0, Math.min(1, user.getName().length())).toUpperCase();
                FontMetrics fm = g2.getFontMetrics();
                int tx = (getWidth() - fm.stringWidth(initial)) / 2;
                int ty = (getHeight() - fm.getHeight()) / 2 + fm.getAscent();
                g2.drawString(initial, tx, ty);
                g2.dispose();
            }
        };
        avatar.setPreferredSize(new Dimension(28, 28));
        avatar.setOpaque(false);

        userLabel = new JLabel("Trader: " + user.getName());
        userLabel.setFont(FONT_BOLD);
        userLabel.setForeground(textDark);

        userBadge.add(avatar);
        userBadge.add(userLabel);

        // Header Action Buttons
        JPanel actionControls = new JPanel(new FlowLayout(FlowLayout.RIGHT, 6, 0));
        actionControls.setOpaque(false);

        IconButton refreshBtn = new IconButton(IconType.REFRESH);
        refreshBtn.setToolTipText("Refresh Market Prices");
        refreshBtn.getAccessibleContext().setAccessibleName("Refresh Market Prices");
        refreshBtn.addActionListener(e -> onRefresh());

        IconButton themeToggleBtn = new IconButton(IconType.SUN);
        themeToggleBtn.setToolTipText("Toggle Light/Dark Theme");
        themeToggleBtn.getAccessibleContext().setAccessibleName("Toggle Light/Dark Theme");
        themeToggleBtn.addActionListener(e -> toggleTheme());

        IconButton settingsBtn = new IconButton(IconType.GEAR);
        settingsBtn.setToolTipText("Open Simulator Settings");
        settingsBtn.getAccessibleContext().setAccessibleName("Open Simulator Settings");
        settingsBtn.addActionListener(e -> openSettingsDialog());

        IconButton notifyBtn = new IconButton(IconType.BELL);
        notifyBtn.setToolTipText("Notifications & Logs");
        notifyBtn.getAccessibleContext().setAccessibleName("Notifications & Logs");
        notifyBtn.addActionListener(e -> openNotificationDialog());

        actionControls.add(refreshBtn);
        actionControls.add(themeToggleBtn);
        actionControls.add(settingsBtn);
        actionControls.add(notifyBtn);

        rightPanel.add(statusBadge);
        rightPanel.add(timeLabel);
        rightPanel.add(userBadge);
        rightPanel.add(actionControls);

        headerPanel.add(leftBrand, BorderLayout.WEST);
        headerPanel.add(rightPanel, BorderLayout.EAST);

        // Adjust alignment padding
        leftBrand.setBorder(new EmptyBorder(12, 16, 12, 0));
        rightPanel.setBorder(new EmptyBorder(12, 0, 12, 16));

        return headerPanel;
    }

    private JPanel buildContent() {
        JPanel content = new JPanel(new BorderLayout(20, 0));
        content.setOpaque(false);
        content.setBorder(new EmptyBorder(20, 24, 20, 24));

        // Left Panel (Watchlist + Order Pad)
        JPanel leftPanel = new JPanel(new BorderLayout(0, 16));
        leftPanel.setOpaque(false);
        leftPanel.setPreferredSize(new Dimension(380, 0));
        leftPanel.add(buildMarketSection(), BorderLayout.CENTER);
        leftPanel.add(buildTradePanel(), BorderLayout.SOUTH);

        // Right Panel (Summary Cards + Tables)
        JPanel rightPanel = new JPanel(new BorderLayout(0, 20));
        rightPanel.setOpaque(false);
        rightPanel.add(buildSummaryBar(), BorderLayout.NORTH);

        JPanel rightTables = new JPanel(new GridLayout(2, 1, 0, 20));
        rightTables.setOpaque(false);
        rightTables.add(buildHoldingsPanel());
        rightTables.add(buildHistoryPanel());

        rightPanel.add(rightTables, BorderLayout.CENTER);

        // JSplitPane for responsive layout
        JSplitPane splitPane = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT, leftPanel, rightPanel);
        splitPane.setOpaque(false);
        splitPane.setBorder(null);
        splitPane.setDividerSize(10);
        splitPane.setDividerLocation(380);

        // Custom split divider rendering to match theme backgrounds
        splitPane.setUI(new javax.swing.plaf.basic.BasicSplitPaneUI() {
            @Override
            public javax.swing.plaf.basic.BasicSplitPaneDivider createDefaultDivider() {
                return new javax.swing.plaf.basic.BasicSplitPaneDivider(this) {
                    @Override
                    public void paint(Graphics g) {
                        g.setColor(bgApp);
                        g.fillRect(0, 0, getWidth(), getHeight());
                        g.setColor(borderSoft);
                        g.drawLine(getWidth() / 2, 0, getWidth() / 2, getHeight());
                    }
                };
            }
        });

        content.add(splitPane, BorderLayout.CENTER);
        return content;
    }

    private JPanel buildSummaryBar() {
        JPanel bar = new JPanel(new GridLayout(2, 3, 16, 16));
        bar.setOpaque(false);

        balanceLabel = createValueLabel("₹0.00");
        investedLabel = createValueLabel("₹0.00");
        currentValueLabel = createValueLabel("₹0.00");
        profitLossLabel = createValueLabel("₹0.00");
        todayProfitLabel = createValueLabel("₹0.00");
        returnPctLabel = createValueLabel("0.00%");

        balanceTrend = new TrendBadge("Steady");
        investedTrend = new TrendBadge("Active");
        currentValueTrend = new TrendBadge("—");
        profitLossTrend = new TrendBadge("—");
        todayProfitTrend = new TrendBadge("—");
        returnPctTrend = new TrendBadge("—");

        bar.add(createSummaryCard("Available Balance", balanceLabel, balanceTrend, "Available cash", accentBlue,
                IconType.WALLET, "Cash ready for trading."));
        bar.add(createSummaryCard("Invested Amount", investedLabel, investedTrend, "Total deployed", accentIndigo,
                IconType.PORTFOLIO, "Total capital deployed."));
        bar.add(createSummaryCard("Current Value", currentValueLabel, currentValueTrend, "Portfolio value", accentTeal,
                IconType.CHART, "Current valuation of your holdings."));
        bar.add(createSummaryCard("Unrealized P&L", profitLossLabel, profitLossTrend, "Open position P&L", accentPurple,
                IconType.TRANSACTION, "Unrealized profit/loss on your current holdings."));
        bar.add(createSummaryCard("Last Refresh P&L", todayProfitLabel, todayProfitTrend, "Latest refresh move", accentOrange,
                IconType.CLOCK, "Estimated P&L change from the latest simulated price refresh."));
        bar.add(createSummaryCard("Portfolio Return %", returnPctLabel, returnPctTrend, "Total Yield", accentBlue,
                IconType.PERCENT, "Percent return relative to invested capital."));

        return bar;
    }

    private JLabel createValueLabel(String text) {
        JLabel label = new JLabel(text);
        label.setFont(FONT_VALUE);
        label.setForeground(textDark);
        return label;
    }

    private JPanel createSummaryCard(String title, JLabel valueLabel, TrendBadge trendBadge, String descText, Color accent,
                                     IconType iconType, String tooltip) {
        RoundedCard card = new RoundedCard(14, true);
        card.setLayout(new BorderLayout(10, 6));
        card.setBorder(new EmptyBorder(14, 18, 14, 18));
        card.setToolTipText(tooltip);
        card.setAccentColor(accent);

        JPanel top = new JPanel(new BorderLayout(8, 0));
        top.setOpaque(false);

        IconBadge badge = new IconBadge(iconType, accent);
        JLabel titleLabel = new JLabel(title);
        titleLabel.setFont(FONT_CARD_TITLE);
        titleLabel.setForeground(textMuted);
        titleLabel.putClientProperty("tf.role", "muted");

        top.add(badge, BorderLayout.WEST);
        top.add(titleLabel, BorderLayout.CENTER);

        JPanel centerPanel = new JPanel(new BorderLayout(0, 4));
        centerPanel.setOpaque(false);

        valueLabel.setFont(new Font("Segoe UI", Font.BOLD, 22));
        valueLabel.setForeground(textDark);
        centerPanel.add(valueLabel, BorderLayout.NORTH);

        JPanel bottomPanel = new JPanel(new BorderLayout(8, 0));
        bottomPanel.setOpaque(false);

        JLabel descLabel = new JLabel(descText);
        descLabel.setFont(new Font("Segoe UI", Font.PLAIN, 10));
        descLabel.setForeground(textMuted);
        descLabel.putClientProperty("tf.role", "muted");

        bottomPanel.add(descLabel, BorderLayout.WEST);
        bottomPanel.add(trendBadge, BorderLayout.EAST);

        centerPanel.add(bottomPanel, BorderLayout.SOUTH);

        card.add(top, BorderLayout.NORTH);
        card.add(centerPanel, BorderLayout.CENTER);
        return card;
    }

    private JPanel buildMarketSection() {
        String[] columns = {"Symbol", "Company", "Current Price (₹)", "Change (%)"};
        marketTableModel = newDefaultModel(columns);

        marketTable = createStyledTable(marketTableModel);
        marketTable.getColumnModel().getColumn(0).setCellRenderer(new LogoSymbolRenderer());
        marketTable.getColumnModel().getColumn(0).setPreferredWidth(95);
        marketTable.getColumnModel().getColumn(1).setPreferredWidth(120);
        marketTable.getColumnModel().getColumn(2).setCellRenderer(new MoneyCellRenderer());
        marketTable.getColumnModel().getColumn(3).setCellRenderer(new ChangeCellRenderer());

        marketScroll = wrapTable(marketTable);

        return wrapScrollInRoundedCard(marketScroll, "Market Watch");
    }

    private JPanel buildTradePanel() {
        RoundedCard panel = new RoundedCard(14, false);
        panel.setLayout(new GridBagLayout());
        panel.setBorder(new EmptyBorder(16, 16, 16, 16));

        GridBagConstraints gbc = new GridBagConstraints();
        gbc.fill = GridBagConstraints.HORIZONTAL;
        gbc.gridx = 0;
        gbc.weightx = 1.0;

        // Panel Title
        JLabel title = new JLabel("ORDER PAD");
        title.setFont(FONT_SECTION);
        title.setForeground(textDark);
        gbc.gridy = 0;
        gbc.insets = new Insets(0, 0, 12, 0);
        panel.add(title, gbc);

        // Selection Details
        JPanel selectedPanel = new JPanel(new BorderLayout());
        selectedPanel.setOpaque(false);
        selectedPanel.setBorder(BorderFactory.createCompoundBorder(
            BorderFactory.createLineBorder(borderSoft, 1, true),
            new EmptyBorder(8, 12, 8, 12)
        ));

        JPanel symbolPane = new JPanel(new GridLayout(2, 1, 0, 2));
        symbolPane.setOpaque(false);

        orderStockSymbol = new JLabel("SELECT STOCK");
        orderStockSymbol.setFont(FONT_BOLD);
        orderStockSymbol.setForeground(textDark);

        orderStockName = new JLabel("Choose from Market Watch");
        orderStockName.setFont(FONT_CARD_TITLE);
        orderStockName.setForeground(textMuted);
        orderStockName.putClientProperty("tf.role", "muted");

        symbolPane.add(orderStockSymbol);
        symbolPane.add(orderStockName);

        orderStockPrice = new JLabel("₹0.00");
        orderStockPrice.setFont(FONT_VALUE);
        orderStockPrice.setForeground(textMuted);
        orderStockPrice.putClientProperty("tf.role", "semantic");
        orderStockPrice.setHorizontalAlignment(SwingConstants.RIGHT);

        selectedPanel.add(symbolPane, BorderLayout.WEST);
        selectedPanel.add(orderStockPrice, BorderLayout.EAST);

        gbc.gridy = 1;
        gbc.insets = new Insets(0, 0, 14, 0);
        panel.add(selectedPanel, gbc);

        // Inputs Panel
        JPanel inputsPanel = new JPanel(new BorderLayout(10, 0));
        inputsPanel.setOpaque(false);

        JLabel qtyLabel = new JLabel("Quantity");
        qtyLabel.setFont(FONT_BOLD);
        qtyLabel.setForeground(textDark);

        quantityField = new JTextField();
        qtyLabel.setLabelFor(quantityField);
        quantityField.setFont(new Font("Segoe UI", Font.BOLD, 14));
        quantityField.setPreferredSize(new Dimension(80, 34));
        quantityField.setBackground(isDarkMode ? new Color(22, 28, 46) : Color.WHITE);
        quantityField.setForeground(textDark);
        quantityField.setCaretColor(textDark);
        quantityField.setBorder(BorderFactory.createCompoundBorder(
            BorderFactory.createLineBorder(borderSoft, 1, true),
            new EmptyBorder(6, 12, 6, 12)
        ));

        quantityField.addFocusListener(new java.awt.event.FocusListener() {
            @Override
            public void focusGained(java.awt.event.FocusEvent e) {
                quantityField.setBorder(BorderFactory.createCompoundBorder(
                    BorderFactory.createLineBorder(accentBlue, 1, true),
                    new EmptyBorder(6, 12, 6, 12)
                ));
            }
            @Override
            public void focusLost(java.awt.event.FocusEvent e) {
                quantityField.setBorder(BorderFactory.createCompoundBorder(
                    BorderFactory.createLineBorder(borderSoft, 1, true),
                    new EmptyBorder(6, 12, 6, 12)
                ));
            }
        });

        // Quick Quantity Buttons
        JPanel quickQty = new JPanel(new FlowLayout(FlowLayout.RIGHT, 4, 0));
        quickQty.setOpaque(false);

        q5Btn = new RoundedButton("+5", selectionBg, textDark);
        q5Btn.setPreferredSize(new Dimension(34, 26));
        q5Btn.setFont(new Font("Segoe UI", Font.BOLD, 10));
        q5Btn.addActionListener(e -> addQuantity(5));

        q10Btn = new RoundedButton("+10", selectionBg, textDark);
        q10Btn.setPreferredSize(new Dimension(40, 26));
        q10Btn.setFont(new Font("Segoe UI", Font.BOLD, 10));
        q10Btn.addActionListener(e -> addQuantity(10));

        q50Btn = new RoundedButton("+50", selectionBg, textDark);
        q50Btn.setPreferredSize(new Dimension(40, 26));
        q50Btn.setFont(new Font("Segoe UI", Font.BOLD, 10));
        q50Btn.addActionListener(e -> addQuantity(50));

        maxBtn = new RoundedButton("MAX", accentBlue);
        maxBtn.setPreferredSize(new Dimension(46, 26));
        maxBtn.setFont(new Font("Segoe UI", Font.BOLD, 10));
        maxBtn.addActionListener(e -> fillMaxQuantity());

        quickQty.add(q5Btn);
        quickQty.add(q10Btn);
        quickQty.add(q50Btn);
        quickQty.add(maxBtn);

        inputsPanel.add(qtyLabel, BorderLayout.WEST);
        inputsPanel.add(quantityField, BorderLayout.CENTER);
        inputsPanel.add(quickQty, BorderLayout.EAST);

        gbc.gridy = 2;
        gbc.insets = new Insets(0, 0, 8, 0);
        panel.add(inputsPanel, gbc);

        // Estimations
        JPanel estimates = new JPanel(new BorderLayout());
        estimates.setOpaque(false);

        estimateLabel = new JLabel("Est. Value: ₹0.00");
        estimateLabel.setFont(FONT_BODY);
        estimateLabel.setForeground(textMuted);
        estimateLabel.putClientProperty("tf.role", "muted");

        errorLabel = new JLabel("");
        errorLabel.setFont(FONT_BOLD);
        errorLabel.setForeground(textBearish);
        errorLabel.putClientProperty("tf.role", "semantic");

        estimates.add(estimateLabel, BorderLayout.WEST);
        estimates.add(errorLabel, BorderLayout.EAST);

        gbc.gridy = 3;
        gbc.insets = new Insets(0, 0, 14, 0);
        panel.add(estimates, gbc);

        // Action Buttons (BUY & SELL)
        JPanel actions = new JPanel(new GridLayout(1, 2, 10, 0));
        actions.setOpaque(false);

        RoundedButton buyBtn = new RoundedButton("BUY ORDER", buyColor);
        buyBtn.addActionListener(e -> onBuy());

        RoundedButton sellBtn = new RoundedButton("SELL ORDER", sellColor);
        sellBtn.addActionListener(e -> onSell());

        actions.add(buyBtn);
        actions.add(sellBtn);

        gbc.gridy = 4;
        gbc.insets = new Insets(0, 0, 0, 0);
        panel.add(actions, gbc);

        // Listeners for inputs
        quantityField.getDocument().addDocumentListener(new javax.swing.event.DocumentListener() {
            @Override public void insertUpdate(javax.swing.event.DocumentEvent e) {
                SwingUtilities.invokeLater(Dashboard.this::refreshOrderEstimate);
            }
            @Override public void removeUpdate(javax.swing.event.DocumentEvent e) {
                SwingUtilities.invokeLater(Dashboard.this::refreshOrderEstimate);
            }
            @Override public void changedUpdate(javax.swing.event.DocumentEvent e) {
                SwingUtilities.invokeLater(Dashboard.this::refreshOrderEstimate);
            }
        });

        marketTable.getSelectionModel().addListSelectionListener(e -> {
            if (!e.getValueIsAdjusting()) {
                updateOrderPad();
                updateStatusBar();
            }
        });

        return panel;
    }

    private JPanel buildHoldingsPanel() {
        String[] columns = {"Logo", "Symbol", "Qty", "Avg Price (₹)", "Current (₹)", "Last Price Change", "P/L (₹)", "Return %"};
        holdingsTableModel = newDefaultModel(columns);

        holdingsTable = createStyledTable(holdingsTableModel);
        holdingsTable.setRowHeight(42);
        holdingsTable.getColumnModel().getColumn(0).setCellRenderer(new HoldingsLogoRenderer());
        holdingsTable.getColumnModel().getColumn(0).setPreferredWidth(50);
        holdingsTable.getColumnModel().getColumn(0).setMaxWidth(60);
        holdingsTable.getColumnModel().getColumn(1).setCellRenderer(new CenterCellRenderer());
        holdingsTable.getColumnModel().getColumn(2).setCellRenderer(new CenterCellRenderer());
        holdingsTable.getColumnModel().getColumn(3).setCellRenderer(new MoneyCellRenderer());
        holdingsTable.getColumnModel().getColumn(4).setCellRenderer(new MoneyCellRenderer());
        holdingsTable.getColumnModel().getColumn(5).setCellRenderer(new ChangeCellRenderer());
        holdingsTable.getColumnModel().getColumn(6).setCellRenderer(new ProfitLossCellRenderer());
        holdingsTable.getColumnModel().getColumn(7).setCellRenderer(new ChangeCellRenderer());

        holdingsScroll = wrapTable(holdingsTable);

        return wrapScrollInRoundedCard(holdingsScroll, "Your Holdings");
    }

    private JPanel buildHistoryPanel() {
        String[] columns = {"Type", "Symbol", "Qty", "Price (₹)", "Total (₹)", "Date / Time"};
        historyTableModel = newDefaultModel(columns);

        historyTable = createStyledTable(historyTableModel);
        historyTable.getColumnModel().getColumn(0).setCellRenderer(new TypeCellRenderer());
        historyTable.getColumnModel().getColumn(2).setCellRenderer(new CenterCellRenderer());
        historyTable.getColumnModel().getColumn(3).setCellRenderer(new MoneyCellRenderer());
        historyTable.getColumnModel().getColumn(4).setCellRenderer(new MoneyCellRenderer());

        historyScroll = wrapTable(historyTable);

        return wrapScrollInRoundedCard(historyScroll, "Recent Transactions");
    }

    private JPanel buildStatusBar() {
        statusBarPanel = new JPanel(new BorderLayout());
        statusBarPanel.setBackground(statusBg);
        statusBarPanel.setBorder(BorderFactory.createCompoundBorder(
            BorderFactory.createMatteBorder(1, 0, 0, 0, borderSoft),
            new EmptyBorder(8, 24, 8, 24)
        ));

        JPanel left = new JPanel(new FlowLayout(FlowLayout.LEFT, 24, 0));
        left.setOpaque(false);

        statusMarketLabel = statusLabel("Market Status : OPEN (Simulation)");
        statusRefreshLabel = statusLabel("Last Refresh : —");
        statusSelectedLabel = statusLabel("Selected Stock : —");

        left.add(statusMarketLabel);
        left.add(statusRefreshLabel);
        left.add(statusSelectedLabel);

        JPanel right = new JPanel(new FlowLayout(FlowLayout.RIGHT, 20, 0));
        right.setOpaque(false);

        statusPortfolioValueLabel = statusLabel("Net Worth: ₹0.00 (Cash + Stocks)");
        statusPortfolioValueLabel.setFont(FONT_BOLD);
        statusPortfolioValueLabel.setForeground(accentTeal);
        statusPortfolioValueLabel.putClientProperty("tf.role", "teal");

        JLabel versionLabel = statusLabel("v2.0");
        versionLabel.setFont(new Font("Segoe UI", Font.BOLD, 10));
        versionLabel.setForeground(textMuted);
        versionLabel.putClientProperty("tf.role", "muted");

        right.add(statusPortfolioValueLabel);
        right.add(versionLabel);

        statusBarPanel.add(left, BorderLayout.WEST);
        statusBarPanel.add(right, BorderLayout.EAST);
        return statusBarPanel;
    }

    private JLabel statusLabel(String text) {
        JLabel label = new JLabel(text);
        label.setFont(FONT_STATUS);
        label.setForeground(textMuted);
        label.putClientProperty("tf.role", "muted");
        return label;
    }

    private void stopTimers() {
        if (headerClockTimer != null) {
            headerClockTimer.stop();
        }
        if (statusBadge != null) {
            statusBadge.stop();
        }
    }

    // =========================================================================
    // Dynamic Operations
    // =========================================================================

    private void addQuantity(int amount) {
        if (getSelectedStock() == null) {
            return;
        }
        String txt = quantityField.getText().trim();
        long current = 0L;
        if (!txt.isEmpty()) {
            if (!txt.matches("\\d+")) {
                errorLabel.setText("Invalid quantity");
                return;
            }
            try {
                current = Long.parseLong(txt);
            } catch (NumberFormatException ex) {
                quantityField.setText(String.valueOf(Integer.MAX_VALUE));
                return;
            }
        }
        long next = Math.min((long) Integer.MAX_VALUE, current + amount);
        quantityField.setText(String.valueOf(next));
    }

    private void fillMaxQuantity() {
        Stock stock = getSelectedStock();
        if (stock == null) {
            return;
        }
        BigDecimal balance = toMoney(user.getBalance());
        BigDecimal price = toMoney(stock.getCurrentPrice());
        int max = price.compareTo(BigDecimal.ZERO) > 0
                ? balance.divideToIntegralValue(price)
                        .min(BigDecimal.valueOf(Integer.MAX_VALUE))
                        .intValue()
                : 0;
        if (max > 0) {
            quantityField.setText(String.valueOf(max));
        } else {
            quantityField.setText("0");
        }
    }

    private void toggleTheme() {
        isDarkMode = !isDarkMode;
        updateThemeColors();
        applyThemeToComponents();
        repaint();
    }

    private void applyThemeToComponents() {
        getContentPane().setBackground(bgApp);

        if (headerPanel != null) {
            headerPanel.setBackground(headerBg);
            headerPanel.setBorder(BorderFactory.createMatteBorder(0, 0, 1, 0, borderSoft));
        }
        if (titleLabel != null) {
            titleLabel.setForeground(isDarkMode ? Color.WHITE : textDark);
        }
        if (subtitleLabel != null) {
            subtitleLabel.setForeground(textMuted);
        }
        if (userLabel != null) {
            userLabel.setForeground(textDark);
        }
        if (timeLabel != null) {
            timeLabel.setForeground(textMuted);
        }

        for (JTable t : new JTable[]{marketTable, holdingsTable, historyTable}) {
            if (t != null) {
                t.setBackground(panelBg);
                t.setForeground(textDark);
                t.setSelectionBackground(selectionBg);
                t.setSelectionForeground(textDark);
                t.setGridColor(borderSoft);

                JTableHeader th = t.getTableHeader();
                if (th != null) {
                    th.setBackground(tableHeaderBg);
                    th.setForeground(textDark);
                    th.setBorder(BorderFactory.createMatteBorder(0, 0, 1, 0, borderSoft));
                }
            }
        }

        for (JScrollPane sp : new JScrollPane[]{marketScroll, holdingsScroll, historyScroll}) {
            if (sp != null) {
                sp.setBorder(BorderFactory.createLineBorder(borderSoft, 1, true));
                sp.getViewport().setBackground(panelBg);
                sp.getVerticalScrollBar().setBackground(panelBg);
            }
        }

        if (quantityField != null) {
            quantityField.setBackground(isDarkMode ? new Color(22, 28, 46) : Color.WHITE);
            quantityField.setForeground(textDark);
            quantityField.setCaretColor(textDark);
            quantityField.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(borderSoft, 1, true),
                new EmptyBorder(6, 12, 6, 12)
            ));
        }

        if (statusBarPanel != null) {
            statusBarPanel.setBackground(statusBg);
            statusBarPanel.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createMatteBorder(1, 0, 0, 0, borderSoft),
                new EmptyBorder(8, 24, 8, 24)
            ));
        }

        for (RoundedButton btn : new RoundedButton[]{q5Btn, q10Btn, q50Btn}) {
            if (btn != null) {
                btn.setPalette(selectionBg, textDark);
            }
        }

        updateLabelColors(getContentPane());
    }

    private void updateLabelColors(Component comp) {
        if (comp instanceof TrendBadge) {
            return;
        }
        if (comp instanceof JLabel lbl) {
            Object role = lbl.getClientProperty("tf.role");
            if ("semantic".equals(role)) {
                return;
            }
            if ("muted".equals(role)) {
                lbl.setForeground(textMuted);
            } else if ("teal".equals(role)) {
                lbl.setForeground(accentTeal);
            } else if ("title".equals(role)) {
                lbl.setForeground(isDarkMode ? Color.WHITE : textDark);
            } else if (!Objects.equals(lbl.getForeground(), textBullish)
                    && !Objects.equals(lbl.getForeground(), textBearish)) {
                lbl.setForeground(textDark);
            }
        } else if (comp instanceof Container container) {
            for (Component child : container.getComponents()) {
                updateLabelColors(child);
            }
        }
    }

    private void openSettingsDialog() {
        JPanel panel = new JPanel(new GridLayout(3, 2, 10, 12));
        panel.setBorder(new EmptyBorder(14, 14, 14, 14));
        panel.setBackground(panelBg);

        JLabel nameLbl = new JLabel("Trader Profile (Read-Only):");
        nameLbl.setFont(FONT_BOLD);
        nameLbl.setForeground(textDark);
        JTextField nameField = new JTextField(user.getName());
        nameField.setEditable(false);
        nameField.setFocusable(false);
        nameField.setToolTipText("Trader name is read-only.");
        nameField.setBackground(isDarkMode ? new Color(22, 28, 46) : Color.WHITE);
        nameField.setForeground(textDark);
        nameField.setCaretColor(textDark);
        nameField.setBorder(BorderFactory.createCompoundBorder(
            BorderFactory.createLineBorder(borderSoft, 1, true),
            new EmptyBorder(6, 10, 6, 10)
        ));

        JLabel resetLbl = new JLabel("Reset Simulator:");
        resetLbl.setFont(FONT_BOLD);
        resetLbl.setForeground(textDark);

        RoundedButton resetBtn = new RoundedButton("RESET DATA", textBearish);
        resetBtn.addActionListener(e -> {
            int confirm = JOptionPane.showConfirmDialog(panel,
                "Resetting will clear all transaction history, stock holdings, and restore the cash balance to ₹1,00,000.00.\nAre you sure you want to continue?",
                "Confirm Hard Reset", JOptionPane.YES_NO_OPTION, JOptionPane.WARNING_MESSAGE);
            if (confirm == JOptionPane.YES_OPTION) {
                user.resetTradingAccount();
                boolean saved = persistData();
                refreshAllViews();
                if (saved) {
                    JOptionPane.showMessageDialog(panel, "Local simulator data reset successfully.", "Reset Done", JOptionPane.INFORMATION_MESSAGE);
                } else {
                    JOptionPane.showMessageDialog(panel,
                            "Simulator account was reset for this session, but changes could not be saved.",
                            "Save Warning", JOptionPane.WARNING_MESSAGE);
                }
            }
        });

        panel.add(nameLbl);
        panel.add(nameField);
        panel.add(new JLabel(""));
        panel.add(new JLabel(""));
        panel.add(resetLbl);
        panel.add(resetBtn);

        JOptionPane.showOptionDialog(
                this,
                panel,
                "System Settings",
                JOptionPane.DEFAULT_OPTION,
                JOptionPane.PLAIN_MESSAGE,
                null,
                new Object[]{"Close"},
                "Close"
        );
    }

    private void openNotificationDialog() {
        List<Transaction> txs = user.getRecentTransactions();
        if (txs.isEmpty()) {
            JOptionPane.showMessageDialog(this, "No transaction updates recorded in this session.", "Activity Stream", JOptionPane.INFORMATION_MESSAGE);
            return;
        }

        StringBuilder sb = new StringBuilder("TradeFlow Log Alerts:\n\n");
        int limit = Math.min(8, txs.size());
        for (int i = 0; i < limit; i++) {
            Transaction tx = txs.get(i);
            sb.append(String.format("• %s Order Filled: %d %s @ ₹%s (%s)\n",
                tx.getType(), tx.getQuantity(), tx.getSymbol(), MONEY_FMT.format(tx.getPricePerShare()), tx.getFormattedTimestamp()));
        }
        JOptionPane.showMessageDialog(this, sb.toString(), "Activity Log Alerts", JOptionPane.INFORMATION_MESSAGE);
    }

    // =========================================================================
    // Core Trading Actions
    // =========================================================================

    private void onRefresh() {
        market.refreshPrices();
        lastRefreshTime = LocalTime.now().format(TIME_FMT);
        refreshAllViews();
        boolean saved = persistData();
        animateMarketRefresh();

        if (saved) {
            JOptionPane.showMessageDialog(this,
                    "Updated stock prices with simulated volatility.",
                    "Prices Synced",
                    JOptionPane.INFORMATION_MESSAGE);
        } else {
            JOptionPane.showMessageDialog(this,
                    "Stock prices updated for this session, but changes could not be saved.",
                    "Save Warning",
                    JOptionPane.WARNING_MESSAGE);
        }
    }

    private void animateMarketRefresh() {
        if (marketScroll == null) {
            return;
        }
        marketScroll.setBorder(BorderFactory.createLineBorder(accentIndigo, 2, true));
        Timer timer = new Timer(400, e ->
                marketScroll.setBorder(BorderFactory.createLineBorder(borderSoft, 1, true)));
        timer.setRepeats(false);
        timer.start();
    }

    private void onBuy() {
        Stock stock = getSelectedStock();
        if (stock == null) {
            showError("Please select a stock from Market Watch before buying.");
            return;
        }

        Integer qty = parseQuantity();
        if (qty == null) {
            return;
        }

        BigDecimal unitPrice = toMoney(stock.getCurrentPrice());
        BigDecimal cost = unitPrice.multiply(BigDecimal.valueOf(qty))
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal availableBalance = toMoney(user.getBalance());
        if (cost.compareTo(availableBalance) > 0) {
            showError("Insufficient cash balance.\nRequires: ₹" + MONEY_FMT.format(cost)
                    + "\nAvailable: ₹" + MONEY_FMT.format(availableBalance));
            return;
        }

        int confirm = JOptionPane.showConfirmDialog(this,
                String.format("Buy %d share(s) of %s for ₹%s?",
                        qty, stock.getCompany(), MONEY_FMT.format(cost)),
                "Confirm Buy Order",
                JOptionPane.YES_NO_OPTION);

        if (confirm != JOptionPane.YES_OPTION) {
            return;
        }

        if (user.buyStock(stock, qty)) {
            boolean saved = persistData();
            refreshAllViews();
            quantityField.setText("");
            if (saved) {
                JOptionPane.showMessageDialog(this,
                        "Successfully filled buy order for " + qty + " shares of " + stock.getCompany() + ".",
                        "Order Executed",
                        JOptionPane.INFORMATION_MESSAGE);
            } else {
                JOptionPane.showMessageDialog(this,
                        "Buy order executed for this session, but changes could not be saved.",
                        "Save Warning",
                        JOptionPane.WARNING_MESSAGE);
            }
        } else {
            showError("Unable to execute order. Please review your balance.");
        }
    }

    private void onSell() {
        Stock stock = getSelectedStock();
        if (stock == null) {
            showError("Please select a stock from Market Watch before selling.");
            return;
        }

        Integer qty = parseQuantity();
        if (qty == null) {
            return;
        }

        int owned = user.getPortfolio().getQuantity(stock.getSymbol());
        if (owned <= 0) {
            showError("You do not own shares of " + stock.getCompany() + ".");
            return;
        }
        if (qty > owned) {
            showError("Insufficient shares owned. You own " + owned
                    + " share(s) of " + stock.getCompany() + ".");
            return;
        }

        BigDecimal unitPrice = toMoney(stock.getCurrentPrice());
        BigDecimal proceeds = unitPrice.multiply(BigDecimal.valueOf(qty))
                .setScale(2, RoundingMode.HALF_UP);
        int confirm = JOptionPane.showConfirmDialog(this,
                String.format("Sell %d share(s) of %s for ₹%s?",
                        qty, stock.getCompany(), MONEY_FMT.format(proceeds)),
                "Confirm Sell Order",
                JOptionPane.YES_NO_OPTION);

        if (confirm != JOptionPane.YES_OPTION) {
            return;
        }

        if (user.sellStock(stock, qty)) {
            boolean saved = persistData();
            refreshAllViews();
            quantityField.setText("");
            if (saved) {
                JOptionPane.showMessageDialog(this,
                        "Successfully filled sell order for " + qty + " shares of " + stock.getCompany() + ".",
                        "Order Executed",
                        JOptionPane.INFORMATION_MESSAGE);
            } else {
                JOptionPane.showMessageDialog(this,
                        "Sell order executed for this session, but changes could not be saved.",
                        "Save Warning",
                        JOptionPane.WARNING_MESSAGE);
            }
        } else {
            showError("Unable to execute order. Please review your holdings.");
        }
    }

    private Stock getSelectedStock() {
        int row = marketTable.getSelectedRow();
        if (row < 0) {
            return null;
        }
        String symbol = (String) marketTableModel.getValueAt(row, 0);
        return market.getStockBySymbol(symbol);
    }

    private Integer parseQuantity() {
        String text = quantityField.getText().trim();
        if (text.isEmpty()) {
            showError("Quantity field cannot be empty.");
            return null;
        }
        if (text.contains(".") || text.contains(",")) {
            showError("Fractional orders not allowed. Enter a whole number.");
            return null;
        }
        if (!text.matches("\\d+")) {
            showError("Numeric inputs only.");
            return null;
        }
        try {
            int qty = Integer.parseInt(text);
            if (qty <= 0) {
                showError("Order quantity must be positive.");
                return null;
            }
            return qty;
        } catch (NumberFormatException e) {
            showError("Order limit exceeded.");
            return null;
        }
    }

    private void showError(String message) {
        JOptionPane.showMessageDialog(this, message, "Order Invalid", JOptionPane.ERROR_MESSAGE);
    }

    private static BigDecimal toMoney(double amount) {
        return BigDecimal.valueOf(amount).setScale(2, RoundingMode.HALF_UP);
    }

    // =========================================================================
    // View Refreshes
    // =========================================================================

    private void refreshAllViews() {
        refreshSummary();
        refreshMarketTable();
        refreshHoldingsTable();
        refreshHistoryTable();
        updateOrderPad();
        updateStatusBar();
    }

    private double getTodaysProfit() {
        BigDecimal total = BigDecimal.ZERO;
        Portfolio portfolio = user.getPortfolio();
        for (Map.Entry<String, Integer> entry : portfolio.getHoldings().entrySet()) {
            String symbol = entry.getKey();
            int qty = entry.getValue();
            Stock stock = market.getStockBySymbol(symbol);
            if (stock != null) {
                BigDecimal current = stock.getPriceDecimal();
                double changePct = stock.getDailyChangePercent();
                double denom = 1.0 + changePct / 100.0;
                if (denom > 0.0 && Double.isFinite(denom)) {
                    BigDecimal oldPrice = current.divide(BigDecimal.valueOf(denom), 6, RoundingMode.HALF_UP);
                    total = total.add(current.subtract(oldPrice).multiply(BigDecimal.valueOf(qty)));
                }
            }
        }
        return total.setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static String formatSignedInr(double amount) {
        if (Math.abs(amount) < 0.005) {
            return "₹0.00";
        }
        String formatted = MONEY_FMT.format(Math.abs(amount));
        return amount > 0 ? "+₹" + formatted : "-₹" + formatted;
    }

    private void refreshSummary() {
        Portfolio portfolio = user.getPortfolio();
        Map<String, Double> prices = market.getPriceMap();

        double invested = portfolio.getInvestedAmount();
        double currentValue = portfolio.getCurrentValue(prices);
        double profitLoss = portfolio.getProfitLoss(prices);
        double todayProfit = getTodaysProfit();
        double returnPct = invested > 0.0 ? (profitLoss / invested) * 100.0 : 0.0;

        balanceLabel.setText("₹" + MONEY_FMT.format(user.getBalance()));
        investedLabel.setText("₹" + MONEY_FMT.format(invested));
        currentValueLabel.setText("₹" + MONEY_FMT.format(currentValue));

        // Total P/L format
        profitLossLabel.setText(formatSignedInr(profitLoss));
        if (Math.abs(profitLoss) < 0.005) {
            profitLossLabel.setForeground(textDark);
        } else {
            profitLossLabel.setForeground(profitLoss > 0 ? textBullish : textBearish);
        }

        // Today's Profit format
        todayProfitLabel.setText(formatSignedInr(todayProfit));
        if (Math.abs(todayProfit) < 0.005) {
            todayProfitLabel.setForeground(textDark);
        } else {
            todayProfitLabel.setForeground(todayProfit > 0 ? textBullish : textBearish);
        }

        // Return % format
        if (Math.abs(returnPct) < 0.005) {
            returnPctLabel.setText("0.00%");
            returnPctLabel.setForeground(textDark);
        } else {
            String sign = returnPct > 0 ? "+" : "";
            returnPctLabel.setText(sign + String.format("%.2f%%", returnPct));
            returnPctLabel.setForeground(returnPct > 0 ? textBullish : textBearish);
        }

        // Dynamic Trend Badges
        if (balanceTrend != null) {
            balanceTrend.setTrend("Steady", false, true);
        }
        if (investedTrend != null) {
            investedTrend.setTrend("Active", false, true);
        }
        if (currentValueTrend != null && profitLossTrend != null) {
            if (invested > 0) {
                double chg = (profitLoss / invested) * 100.0;
                if (chg >= 0.005) {
                    currentValueTrend.setTrend(String.format("▲ %.2f%%", chg), true, false);
                    profitLossTrend.setTrend(String.format("▲ %.2f%%", chg), true, false);
                } else if (chg <= -0.005) {
                    currentValueTrend.setTrend(String.format("▼ %.2f%%", Math.abs(chg)), false, false);
                    profitLossTrend.setTrend(String.format("▼ %.2f%%", Math.abs(chg)), false, false);
                } else {
                    currentValueTrend.setTrend("0.00%", false, true);
                    profitLossTrend.setTrend("0.00%", false, true);
                }
            } else {
                currentValueTrend.setTrend("—", false, true);
                profitLossTrend.setTrend("—", false, true);
            }
        }
        if (todayProfitTrend != null) {
            double prevValue = currentValue - todayProfit;
            if (prevValue > 0) {
                double todayChg = (todayProfit / prevValue) * 100.0;
                if (todayProfit >= 0.005) {
                    todayProfitTrend.setTrend(String.format("▲ %.2f%%", todayChg), true, false);
                } else if (todayProfit <= -0.005) {
                    todayProfitTrend.setTrend(String.format("▼ %.2f%%", Math.abs(todayChg)), false, false);
                } else {
                    todayProfitTrend.setTrend("0.00%", false, true);
                }
            } else {
                todayProfitTrend.setTrend("—", false, true);
            }
        }
        if (returnPctTrend != null) {
            if (returnPct >= 0.005) {
                returnPctTrend.setTrend("▲ Bullish", true, false);
            } else if (returnPct <= -0.005) {
                returnPctTrend.setTrend("▼ Bearish", false, false);
            } else {
                returnPctTrend.setTrend("Neutral", false, true);
            }
        }
    }

    private void refreshMarketTable() {
        int selected = marketTable.getSelectedRow();
        marketTableModel.setRowCount(0);
        for (Stock stock : market.getStocks()) {
            marketTableModel.addRow(new Object[]{
                    stock.getSymbol(),
                    stock.getCompany(),
                    stock.getCurrentPrice(),
                    stock.getDailyChangePercent() / 100.0
            });
        }
        if (selected >= 0 && selected < marketTable.getRowCount()) {
            marketTable.setRowSelectionInterval(selected, selected);
        }
    }

    private void refreshHoldingsTable() {
        holdingsTableModel.setRowCount(0);
        Portfolio portfolio = user.getPortfolio();
        Map<String, Double> prices = market.getPriceMap();

        for (Map.Entry<String, Integer> entry : portfolio.getHoldings().entrySet()) {
            String symbol = entry.getKey();
            int qty = entry.getValue();
            double avg = portfolio.getAveragePrice(symbol);
            double current = prices.getOrDefault(symbol, 0.0);
            double pl = portfolio.getHoldingProfitLossDecimal(symbol, current).doubleValue();

            Stock stock = market.getStockBySymbol(symbol);
            double dailyChange = stock != null ? stock.getDailyChangePercent() : 0.0;
            double returnPct = avg > 0.0 ? ((current - avg) / avg) * 100.0 : 0.0;

            holdingsTableModel.addRow(new Object[]{
                    symbol,
                    symbol,
                    qty,
                    avg,
                    current,
                    dailyChange / 100.0,
                    pl,
                    returnPct / 100.0
            });
        }
    }

    private void refreshHistoryTable() {
        historyTableModel.setRowCount(0);
        List<Transaction> recent = user.getRecentTransactions();
        int limit = Math.min(50, recent.size());
        for (int i = 0; i < limit; i++) {
            Transaction tx = recent.get(i);
            historyTableModel.addRow(new Object[]{
                    tx.getType().name(),
                    tx.getSymbol(),
                    tx.getQuantity(),
                    tx.getPricePerShare(),
                    tx.getTotalAmount(),
                    tx.getFormattedTimestamp()
            });
        }
    }

    private void refreshOrderEstimate() {
        Stock stock = getSelectedStock();
        if (stock == null) {
            estimateLabel.setText("Est. Value: ₹0.00");
            errorLabel.setText("");
            return;
        }
        String txt = quantityField.getText().trim();
        if (txt.isEmpty()) {
            estimateLabel.setText("Est. Value: ₹0.00");
            errorLabel.setText("");
            return;
        }
        if (!txt.matches("\\d+")) {
            estimateLabel.setText("Est. Value: —");
            errorLabel.setText("Invalid quantity");
            return;
        }
        try {
            int qty = Integer.parseInt(txt);
            if (qty <= 0) {
                estimateLabel.setText("Est. Value: —");
                errorLabel.setText("Must be > 0");
                return;
            }
            BigDecimal unitPrice = toMoney(stock.getCurrentPrice());
            BigDecimal est = unitPrice.multiply(BigDecimal.valueOf(qty))
                    .setScale(2, RoundingMode.HALF_UP);
            BigDecimal availableBalance = user.getBalanceDecimal();
            estimateLabel.setText("Est. Value: ₹" + MONEY_FMT.format(est));
            int owned = user.getPortfolio().getQuantity(stock.getSymbol());
            if (est.compareTo(availableBalance) > 0) {
                if (owned > 0) {
                    errorLabel.setText("Over cash (sell up to " + owned + ")");
                } else {
                    errorLabel.setText("Exceeds cash balance");
                }
            } else {
                errorLabel.setText("");
            }
        } catch (NumberFormatException ex) {
            estimateLabel.setText("Est. Value: —");
            errorLabel.setText("Over limit");
        }
    }

    private void updateOrderPad() {
        if (orderStockSymbol == null) return;
        Stock stock = getSelectedStock();
        boolean hasSelection = stock != null;
        quantityField.setEnabled(hasSelection);
        for (RoundedButton btn : new RoundedButton[]{q5Btn, q10Btn, q50Btn, maxBtn}) {
            if (btn != null) {
                btn.setEnabled(hasSelection);
            }
        }
        if (!hasSelection) {
            orderStockSymbol.setText("SELECT STOCK");
            orderStockName.setText("Choose from Market Watch");
            orderStockPrice.setText("₹0.00");
            orderStockPrice.setForeground(textMuted);
            estimateLabel.setText("Est. Value: ₹0.00");
            errorLabel.setText("");
            return;
        }

        orderStockSymbol.setText(stock.getSymbol());
        orderStockName.setText(stock.getCompany());

        double price = stock.getCurrentPrice();
        double pct = stock.getDailyChangePercent();
        String trendStr = pct >= 0 ? "+" : "";
        orderStockPrice.setText(String.format("₹%s (%s%.2f%%)", MONEY_FMT.format(price), trendStr, pct));
        orderStockPrice.setForeground(pct >= 0 ? textBullish : textBearish);

        refreshOrderEstimate();
    }



    private void updateStatusBar() {
        if (statusMarketLabel == null) return;
        statusMarketLabel.setText("Market Status : OPEN (Simulation)");
        statusRefreshLabel.setText("Last Refresh : " + lastRefreshTime);

        Stock stock = getSelectedStock();
        if (stock == null) {
            statusSelectedLabel.setText("Selected Stock : —");
        } else {
            statusSelectedLabel.setText("Selected Stock : " + stock.getSymbol() + " (" + stock.getCompany() + ")");
        }

        Portfolio portfolio = user.getPortfolio();
        double totalVal = portfolio.getCurrentValue(market.getPriceMap()) + user.getBalance();
        statusPortfolioValueLabel.setText("Net Worth: ₹" + MONEY_FMT.format(totalVal) + " (Cash + Stocks)");
        statusPortfolioValueLabel.setForeground(accentTeal);
    }

    private boolean persistData() {
        try {
            fileManager.saveAll(market, user);
            return true;
        } catch (IOException e) {
            JOptionPane.showMessageDialog(this,
                    "Unable to save your changes. Please try again.",
                    "Save Error",
                    JOptionPane.ERROR_MESSAGE);
            return false;
        }
    }

    // =========================================================================
    // Table Custom Rendering System
    // =========================================================================

    private void applyRowBackground(Component c, JTable table, boolean isSelected, int row) {
        if (isSelected) {
            c.setBackground(selectionBg);
        } else {
            Integer hoveredRow = hoveredTableRows.get(table);
            if (hoveredRow != null && hoveredRow == row) {
                c.setBackground(hoverBg);
            } else {
                c.setBackground(row % 2 == 0 ? panelBg : rowAlt);
            }
        }
    }

    private class HeaderRenderer extends DefaultTableCellRenderer {
        HeaderRenderer() {
            setHorizontalAlignment(SwingConstants.CENTER);
            setFont(new Font("Segoe UI", Font.BOLD, 12));
        }

        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column);
            setBackground(tableHeaderBg);
            setForeground(textDark);
            setBorder(BorderFactory.createMatteBorder(0, 0, 1, 0, borderSoft));
            return this;
        }
    }

    private class AlternatingRowRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            Component c = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column);
            applyRowBackground(c, table, isSelected, row);
            setBorder(new EmptyBorder(0, 12, 0, 12));
            setFont(FONT_BODY);
            setForeground(textDark);
            setHorizontalAlignment(SwingConstants.LEFT);
            return c;
        }
    }

    private class CenterCellRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            Component c = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column);
            applyRowBackground(c, table, isSelected, row);
            setHorizontalAlignment(SwingConstants.CENTER);
            setBorder(new EmptyBorder(0, 8, 0, 8));
            setFont(FONT_BODY);
            setForeground(textDark);
            return c;
        }
    }

    private class MoneyCellRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            if (value instanceof Number) {
                value = "₹" + MONEY_FMT.format(((Number) value).doubleValue());
            }
            Component c = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column);
            applyRowBackground(c, table, isSelected, row);
            setHorizontalAlignment(SwingConstants.RIGHT);
            setBorder(new EmptyBorder(0, 8, 0, 12));
            setFont(FONT_BODY);
            setForeground(textDark);
            return c;
        }
    }

    private class ChangeCellRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            double pct = 0;
            if (value instanceof Number) {
                pct = ((Number) value).doubleValue();
                value = PCT_FMT.format(pct);
            }
            Component c = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column);
            applyRowBackground(c, table, isSelected, row);
            setHorizontalAlignment(SwingConstants.RIGHT);
            setBorder(new EmptyBorder(0, 8, 0, 12));
            setFont(FONT_BOLD);
            if (pct > 0) {
                setForeground(textBullish);
                setText("▲ " + getText());
            } else if (pct < 0) {
                setForeground(textBearish);
                setText("▼ " + getText().replace("-", ""));
            } else {
                setForeground(textDark);
            }
            return c;
        }
    }

    private class ProfitLossCellRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            double pl = 0;
            if (value instanceof Number) {
                pl = ((Number) value).doubleValue();
                value = formatSignedInr(pl);
            }
            Component c = super.getTableCellRendererComponent(table, value, isSelected, hasFocus, row, column);
            applyRowBackground(c, table, isSelected, row);
            setHorizontalAlignment(SwingConstants.RIGHT);
            setBorder(new EmptyBorder(0, 8, 0, 12));
            setFont(FONT_BOLD);
            if (pl > 0) {
                setForeground(textBullish);
            } else if (pl < 0) {
                setForeground(textBearish);
            } else {
                setForeground(textDark);
            }
            return c;
        }
    }

    private class TypeCellRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            String type = value != null ? value.toString() : "";
            JPanel pillPanel = new JPanel(new BorderLayout()) {
                @Override
                protected void paintComponent(Graphics g) {
                    super.paintComponent(g);
                    Graphics2D g2 = (Graphics2D) g.create();
                    g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                    
                    int w = getWidth();
                    int h = getHeight();
                    
                    Color bg = "BUY".equalsIgnoreCase(type) 
                        ? (isDarkMode ? new Color(16, 185, 129, 35) : new Color(209, 250, 229))
                        : (isDarkMode ? new Color(239, 68, 68, 35) : new Color(254, 226, 226));
                    
                    g2.setColor(bg);
                    g2.fillRoundRect(8, 6, w - 16, h - 12, 10, 10);
                    g2.dispose();
                }
            };
            pillPanel.setOpaque(true);
            applyRowBackground(pillPanel, table, isSelected, row);

            JLabel textLabel = new JLabel(type, SwingConstants.CENTER);
            textLabel.setFont(new Font("Segoe UI", Font.BOLD, 10));
            Color textCol = "BUY".equalsIgnoreCase(type) ? textBullish : textBearish;
            textLabel.setForeground(textCol);

            pillPanel.add(textLabel, BorderLayout.CENTER);
            return pillPanel;
        }
    }

    private class HoldingsLogoRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            String symbol = value != null ? value.toString() : "";
            LogoBadge badge = new LogoBadge(symbol);
            applyRowBackground(badge, table, isSelected, row);
            return badge;
        }
    }

    private class LogoSymbolRenderer extends DefaultTableCellRenderer {
        @Override
        public Component getTableCellRendererComponent(JTable table, Object value,
                                                       boolean isSelected, boolean hasFocus,
                                                       int row, int column) {
            String symbol = value != null ? value.toString() : "";
            JPanel cellPanel = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 4));
            cellPanel.setOpaque(true);
            applyRowBackground(cellPanel, table, isSelected, row);

            LogoBadge badge = new LogoBadge(symbol) {
                @Override
                public Dimension getPreferredSize() {
                    return new Dimension(22, 22);
                }
                @Override
                protected void paintComponent(Graphics g) {
                    super.paintComponent(g);
                    Graphics2D g2 = (Graphics2D) g.create();
                    g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

                    int size = 18;
                    int x = (getWidth() - size) / 2;
                    int y = (getHeight() - size) / 2;

                    int hash = symbol.hashCode();
                    int r = Math.abs((hash & 0xFF0000) >> 16) % 150 + 50;
                    int gCol = Math.abs((hash & 0x00FF00) >> 8) % 150 + 50;
                    int b = Math.abs(hash & 0x0000FF) % 150 + 50;
                    Color badgeBg = new Color(r, gCol, b);

                    g2.setColor(badgeBg);
                    g2.fillOval(x, y, size, size);

                    g2.setColor(Color.WHITE);
                    g2.setFont(new Font("Segoe UI", Font.BOLD, 9));
                    String letter = symbol.substring(0, Math.min(symbol.length(), 1));
                    FontMetrics fm = g2.getFontMetrics();
                    int tx = x + (size - fm.stringWidth(letter)) / 2;
                    int ty = y + (size - fm.getHeight()) / 2 + fm.getAscent();
                    g2.drawString(letter, tx, ty);
                    g2.dispose();
                }
            };
            badge.setOpaque(false);

            JLabel textLabel = new JLabel(symbol);
            textLabel.setFont(FONT_BOLD);
            textLabel.setForeground(textDark);

            cellPanel.add(badge);
            cellPanel.add(textLabel);
            return cellPanel;
        }
    }

    private class TrendBadge extends JLabel {
        private Color badgeBg = new Color(0, 0, 0, 0);
        private Color badgeFg = textMuted;

        TrendBadge(String text) {
            super(text);
            setFont(new Font("Segoe UI", Font.BOLD, 10));
            setHorizontalAlignment(SwingConstants.CENTER);
            setBorder(new EmptyBorder(2, 6, 2, 6));
            setOpaque(false);
        }

        public void setTrend(String text, boolean isBullish, boolean isNeutral) {
            setText(text);
            if (isNeutral) {
                badgeBg = isDarkMode ? new Color(75, 85, 99, 40) : new Color(209, 213, 219);
                badgeFg = textMuted;
            } else if (isBullish) {
                badgeBg = isDarkMode ? new Color(16, 185, 129, 35) : new Color(209, 250, 229);
                badgeFg = textBullish;
            } else {
                badgeBg = isDarkMode ? new Color(239, 68, 68, 35) : new Color(254, 226, 226);
                badgeFg = textBearish;
            }
            setForeground(badgeFg);
            repaint();
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g2.setColor(badgeBg);
            g2.fillRoundRect(0, 0, getWidth(), getHeight(), 8, 8);
            g2.dispose();
            super.paintComponent(g);
        }
    }

    // =========================================================================
    // Custom Vector Components & Layout helpers
    // =========================================================================

    private enum IconType {
        WALLET, PORTFOLIO, CHART, TRANSACTION, CLOCK, PERCENT, GEAR, SUN, BELL, REFRESH
    }

    private class VectorIcon implements Icon {
        private final IconType type;
        private final int size;
        private final Color color;

        VectorIcon(IconType type, int size, Color color) {
            this.type = type;
            this.size = size;
            this.color = color;
        }

        @Override
        public void paintIcon(Component c, Graphics g, int x, int y) {
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g2.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
            g2.setColor(color);
            g2.translate(x, y);

            int cx = size / 2;
            int cy = size / 2;

            g2.setStroke(new BasicStroke(1.5f));

            switch (type) {
                case WALLET -> {
                    g2.drawRoundRect(2, 4, size - 4, size - 8, 3, 3);
                    g2.fillOval(size - 7, cy - 2, 4, 4);
                }
                case PORTFOLIO -> {
                    g2.drawRoundRect(3, 5, size - 6, size - 9, 2, 2);
                    g2.drawRoundRect(cx - 3, 2, 6, 4, 1, 1);
                }
                case CHART -> {
                    g2.drawLine(2, size - 3, 2, 2);
                    g2.drawLine(2, size - 3, size - 2, size - 3);
                    g2.drawLine(4, size - 5, 8, size - 10);
                    g2.drawLine(8, size - 10, 12, size - 7);
                    g2.drawLine(12, size - 7, size - 4, 4);
                    g2.drawLine(size - 7, 4, size - 4, 4);
                    g2.drawLine(size - 4, 7, size - 4, 4);
                }
                case TRANSACTION -> {
                    g2.drawLine(3, 4, size - 3, 4);
                    g2.drawLine(3, 8, size - 3, 8);
                    g2.drawLine(3, 12, size - 5, 12);
                }
                case CLOCK -> {
                    g2.drawOval(2, 2, size - 4, size - 4);
                    g2.drawLine(cx, cy, cx, 5);
                    g2.drawLine(cx, cy, cx + 4, cy);
                }
                case PERCENT -> {
                    g2.drawOval(3, 3, 3, 3);
                    g2.drawOval(size - 6, size - 6, 3, 3);
                    g2.drawLine(size - 4, 3, 3, size - 4);
                }
                case GEAR -> {
                    g2.drawOval(cx - 3, cy - 3, 6, 6);
                    for (int i = 0; i < 8; i++) {
                        double angle = i * Math.PI / 4;
                        int x1 = (int) (cx + (cx - 4) * Math.cos(angle));
                        int y1 = (int) (cy + (cy - 4) * Math.sin(angle));
                        int x2 = (int) (cx + (cx - 2) * Math.cos(angle));
                        int y2 = (int) (cy + (cy - 2) * Math.sin(angle));
                        g2.drawLine(x1, y1, x2, y2);
                    }
                    g2.drawOval(cx - 5, cy - 5, 10, 10);
                }
                case SUN -> {
                    if (isDarkMode) {
                        // Paint SUN for turning into light mode
                        g2.drawOval(cx - 3, cy - 3, 6, 6);
                        for (int i = 0; i < 8; i++) {
                            double angle = i * Math.PI / 4;
                            int x1 = (int) (cx + (cx - 5) * Math.cos(angle));
                            int y1 = (int) (cy + (cy - 5) * Math.sin(angle));
                            int x2 = (int) (cx + (cx - 8) * Math.cos(angle));
                            int y2 = (int) (cy + (cy - 8) * Math.sin(angle));
                            g2.drawLine(x1, y1, x2, y2);
                        }
                    } else {
                        // Paint MOON for turning into dark mode
                        g2.drawArc(2, 2, size - 4, size - 4, 50, 260);
                        g2.drawArc(cx - 2, 2, size - 5, size - 4, 90, 180);
                    }
                }
                case BELL -> {
                    g2.drawRoundRect(cx - 4, 4, 8, 8, 3, 3);
                    g2.drawLine(cx - 6, 12, cx + 6, 12);
                    g2.drawArc(cx - 1, 12, 2, 2, 180, 180);
                }
                case REFRESH -> {
                    g2.drawArc(3, 3, size - 6, size - 6, 45, 270);
                    g2.drawLine(cx + 3, 3, cx + 3, 6);
                    g2.drawLine(cx + 3, 3, cx, 3);
                }
            }
            g2.dispose();
        }

        @Override public int getIconWidth() { return size; }
        @Override public int getIconHeight() { return size; }
    }

    private class LogoBadge extends JPanel {
        private final String symbol;

        LogoBadge(String symbol) {
            this.symbol = symbol;
            setOpaque(true);
            setPreferredSize(new Dimension(36, 36));
        }

        @Override
        protected void paintComponent(Graphics g) {
            super.paintComponent(g);
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

            int size = 26;
            int x = (getWidth() - size) / 2;
            int y = (getHeight() - size) / 2;

            int hash = symbol.hashCode();
            int r = Math.abs((hash & 0xFF0000) >> 16) % 150 + 50;
            int gCol = Math.abs((hash & 0x00FF00) >> 8) % 150 + 50;
            int b = Math.abs(hash & 0x0000FF) % 150 + 50;
            Color badgeBg = new Color(r, gCol, b);

            g2.setColor(badgeBg);
            g2.fillOval(x, y, size, size);

            g2.setColor(Color.WHITE);
            g2.setFont(new Font("Segoe UI", Font.BOLD, 11));
            String letter = symbol.substring(0, Math.min(symbol.length(), 1));
            FontMetrics fm = g2.getFontMetrics();
            int tx = x + (size - fm.stringWidth(letter)) / 2;
            int ty = y + (size - fm.getHeight()) / 2 + fm.getAscent();
            g2.drawString(letter, tx, ty);
            g2.dispose();
        }
    }

    private class PulsingBadge extends JPanel {
        private float alpha = 1.0f;
        private boolean fading = true;
        private final Timer pulseTimer;

        PulsingBadge() {
            setOpaque(false);
            pulseTimer = new Timer(60, e -> {
                if (fading) {
                    alpha -= 0.04f;
                    if (alpha <= 0.3f) {
                        alpha = 0.3f;
                        fading = false;
                    }
                } else {
                    alpha += 0.04f;
                    if (alpha >= 1.0f) {
                        alpha = 1.0f;
                        fading = true;
                    }
                }
                repaint();
            });
            pulseTimer.start();
        }

        void stop() {
            pulseTimer.stop();
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

            g2.setColor(isDarkMode ? new Color(16, 185, 129, 30) : new Color(16, 185, 129, 20));
            g2.fillRoundRect(0, 0, getWidth(), getHeight(), getHeight(), getHeight());
            g2.setColor(isDarkMode ? new Color(16, 185, 129, 60) : new Color(16, 185, 129, 45));
            g2.drawRoundRect(0, 0, getWidth() - 1, getHeight() - 1, getHeight(), getHeight());

            g2.setColor(new Color(16, 185, 129, (int) (alpha * 255)));
            g2.fillOval(10, (getHeight() - 8) / 2, 8, 8);

            g2.setColor(textBullish);
            g2.setFont(new Font("Segoe UI", Font.BOLD, 10));
            FontMetrics fm = g2.getFontMetrics();
            int ty = (getHeight() - fm.getHeight()) / 2 + fm.getAscent();
            g2.drawString("MARKET OPEN", 23, ty);

            g2.dispose();
        }

        @Override
        public Dimension getPreferredSize() {
            return new Dimension(112, 24);
        }
    }

    private class RoundedCard extends JPanel {
        private final int arc;
        private Color accentColor = accentBlue;
        private final boolean showAccentStrip;

        RoundedCard(int arc, boolean showAccentStrip) {
            this.arc = arc;
            this.showAccentStrip = showAccentStrip;
            setOpaque(false);
            setBackground(panelBg);
        }

        void setAccentColor(Color accentColor) {
            this.accentColor = accentColor;
        }

        @Override
        protected void paintComponent(Graphics g) {
            super.paintComponent(g);
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

            // Draw shadow
            g2.setColor(shadowColor);
            g2.fillRoundRect(2, 3, getWidth() - 4, getHeight() - 5, arc, arc);

            // Draw card bg
            g2.setColor(panelBg);
            g2.fillRoundRect(0, 0, getWidth() - 3, getHeight() - 3, arc, arc);

            // Draw border
            g2.setColor(borderSoft);
            g2.drawRoundRect(0, 0, getWidth() - 4, getHeight() - 4, arc, arc);

            // Left accent strip
            if (showAccentStrip && accentColor != null) {
                g2.setColor(accentColor);
                g2.fillRoundRect(0, 5, 4, getHeight() - 13, 2, 2);
            }

            g2.dispose();
        }
    }

    private class RoundedButton extends JButton {
        private Color baseColor;
        private Color activeForeground;
        private boolean hovered;
        private boolean pressed;

        RoundedButton(String text, Color baseColor) {
            this(text, baseColor, Color.WHITE);
        }

        RoundedButton(String text, Color baseColor, Color activeForeground) {
            super(text);
            this.baseColor = baseColor;
            this.activeForeground = activeForeground;
            setFont(FONT_BUTTON);
            setForeground(activeForeground);
            setFocusPainted(false);
            setBorderPainted(false);
            setContentAreaFilled(false);
            setOpaque(false);
            setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
            setPreferredSize(new Dimension(Math.max(128, text.length() * 8 + 36), 36));

            addMouseListener(new MouseAdapter() {
                @Override
                public void mouseEntered(MouseEvent e) {
                    hovered = true;
                    repaint();
                }

                @Override
                public void mouseExited(MouseEvent e) {
                    hovered = false;
                    pressed = false;
                    repaint();
                }

                @Override
                public void mousePressed(MouseEvent e) {
                    pressed = true;
                    repaint();
                }

                @Override
                public void mouseReleased(MouseEvent e) {
                    pressed = false;
                    repaint();
                }
            });
        }

        void setPalette(Color baseColor, Color activeForeground) {
            this.baseColor = baseColor;
            this.activeForeground = activeForeground;
            setForeground(activeForeground);
            repaint();
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

            Color fill = baseColor;
            if (!isEnabled()) {
                fill = isDarkMode ? new Color(51, 65, 85) : new Color(203, 213, 225);
                setForeground(isDarkMode ? new Color(100, 116, 139) : new Color(148, 163, 184));
            } else {
                setForeground(activeForeground);
                if (pressed) {
                    fill = baseColor.darker().darker();
                } else if (hovered) {
                    fill = baseColor.darker();
                }
            }

            g2.setColor(fill);
            g2.fillRoundRect(0, 0, getWidth(), getHeight(), 10, 10);
            g2.dispose();
            super.paintComponent(g);
        }
    }

    private class IconButton extends JButton {
        private final IconType type;
        private boolean hovered;
        private boolean pressed;

        IconButton(IconType type) {
            this.type = type;
            setFocusPainted(false);
            setBorderPainted(false);
            setContentAreaFilled(false);
            setOpaque(false);
            setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
            setPreferredSize(new Dimension(32, 32));

            addMouseListener(new MouseAdapter() {
                @Override
                public void mouseEntered(MouseEvent e) {
                    hovered = true;
                    repaint();
                }

                @Override
                public void mouseExited(MouseEvent e) {
                    hovered = false;
                    pressed = false;
                    repaint();
                }

                @Override
                public void mousePressed(MouseEvent e) {
                    pressed = true;
                    repaint();
                }

                @Override
                public void mouseReleased(MouseEvent e) {
                    pressed = false;
                    repaint();
                }
            });
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

            if (hovered) {
                g2.setColor(isDarkMode ? new Color(38, 48, 72) : new Color(229, 231, 235));
                g2.fillOval(0, 0, getWidth(), getHeight());
            }

            Color iconCol = hovered ? textDark : textMuted;
            if (pressed) {
                iconCol = textDark;
            }

            VectorIcon icon = new VectorIcon(type, 16, iconCol);
            int x = (getWidth() - icon.getIconWidth()) / 2;
            int y = (getHeight() - icon.getIconHeight()) / 2;
            icon.paintIcon(this, g2, x, y);

            if (type == IconType.BELL) {
                // If notification dot badge should draw
                List<Transaction> txs = user.getRecentTransactions();
                if (!txs.isEmpty()) {
                    g2.setColor(textBearish);
                    g2.fillOval(getWidth() - 10, 6, 6, 6);
                }
            }

            g2.dispose();
        }
    }

    private class IconBadge extends JPanel {
        private final IconType type;
        private final Color color;

        IconBadge(IconType type, Color color) {
            this.type = type;
            this.color = color;
            setOpaque(false);
            setPreferredSize(new Dimension(32, 32));
            setMinimumSize(new Dimension(32, 32));
        }

        @Override
        protected void paintComponent(Graphics g) {
            Graphics2D g2 = (Graphics2D) g.create();
            g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

            g2.setColor(new Color(color.getRed(), color.getGreen(), color.getBlue(), isDarkMode ? 35 : 22));
            g2.fillRoundRect(0, 0, getWidth(), getHeight(), 8, 8);

            VectorIcon icon = new VectorIcon(type, 16, color);
            int x = (getWidth() - icon.getIconWidth()) / 2;
            int y = (getHeight() - icon.getIconHeight()) / 2;
            icon.paintIcon(this, g2, x, y);

            g2.dispose();
        }
    }

    private static DefaultTableModel newDefaultModel(String[] columns) {
        return new DefaultTableModel(columns, 0) {
            @Override
            public boolean isCellEditable(int row, int column) {
                return false;
            }
        };
    }

    private JTable createStyledTable(DefaultTableModel model) {
        JTable table = new JTable(model);
        table.setFont(FONT_BODY);
        table.setRowHeight(38);
        table.setShowHorizontalLines(true);
        table.setShowVerticalLines(false);
        table.setIntercellSpacing(new Dimension(0, 1));
        table.setFillsViewportHeight(true);
        table.setRowMargin(0);
        table.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);

        JTableHeader header = table.getTableHeader();
        header.setReorderingAllowed(false);
        header.setPreferredSize(new Dimension(0, 36));
        header.setDefaultRenderer(new HeaderRenderer());

        table.setDefaultRenderer(Object.class, new AlternatingRowRenderer());

        hoveredTableRows.put(table, -1);

        table.addMouseMotionListener(new MouseAdapter() {
            @Override
            public void mouseMoved(MouseEvent e) {
                int row = table.rowAtPoint(e.getPoint());
                if (row != hoveredTableRows.get(table)) {
                    hoveredTableRows.put(table, row);
                    table.repaint();
                }
            }
        });

        table.addMouseListener(new MouseAdapter() {
            @Override
            public void mouseExited(MouseEvent e) {
                hoveredTableRows.put(table, -1);
                table.repaint();
            }
        });

        return table;
    }

    private JScrollPane wrapTable(JTable table) {
        JScrollPane scroll = new JScrollPane(table);
        scroll.setBorder(BorderFactory.createLineBorder(borderSoft, 1, true));
        scroll.getViewport().setBackground(panelBg);
        scroll.setWheelScrollingEnabled(true);
        scroll.getVerticalScrollBar().setUnitIncrement(16);
        scroll.getVerticalScrollBar().setPreferredSize(new Dimension(8, 0));
        scroll.getVerticalScrollBar().setBackground(panelBg);
        return scroll;
    }

    private JPanel wrapScrollInRoundedCard(JScrollPane scroll, String headingText) {
        JPanel container = new JPanel(new BorderLayout(0, 8));
        container.setOpaque(false);

        JLabel heading = new JLabel(headingText);
        heading.setFont(FONT_SECTION);
        heading.setForeground(textDark);
        heading.setBorder(new EmptyBorder(0, 4, 4, 0));

        scroll.setBorder(null);

        RoundedCard card = new RoundedCard(12, false);
        card.setLayout(new BorderLayout());
        card.setBorder(new EmptyBorder(8, 8, 8, 8));
        card.add(scroll, BorderLayout.CENTER);

        container.add(heading, BorderLayout.NORTH);
        container.add(card, BorderLayout.CENTER);
        return container;
    }
}
