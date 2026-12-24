-- Per-instrument simulation settings. A new instrument needs only a stock_quotes row, no code change.
ALTER TABLE stock_quotes ADD COLUMN volatility_bps INTEGER DEFAULT 20 NOT NULL;
ALTER TABLE stock_quotes ADD COLUMN tick_size NUMERIC(19, 2) DEFAULT 0.05 NOT NULL;
ALTER TABLE stock_quotes ADD COLUMN min_price NUMERIC(19, 2) DEFAULT 1.00 NOT NULL;
ALTER TABLE stock_quotes ADD COLUMN reference_price NUMERIC(19, 2);
ALTER TABLE stock_quotes ADD CONSTRAINT ck_quotes_volatility CHECK (volatility_bps BETWEEN 1 AND 50);
ALTER TABLE stock_quotes ADD CONSTRAINT ck_quotes_tick CHECK (tick_size > 0);
ALTER TABLE stock_quotes ADD CONSTRAINT ck_quotes_minimum CHECK (min_price > 0);
ALTER TABLE stock_quotes ADD CONSTRAINT ck_quotes_reference CHECK (reference_price > 0);

-- Fictional anchors equal to the original simulated starting prices. Current prices are not changed.
UPDATE stock_quotes SET volatility_bps = 13, reference_price = 17850.00 WHERE symbol = 'AAPL';
UPDATE stock_quotes SET volatility_bps = 16, reference_price = 16800.00 WHERE symbol = 'AMZN';
UPDATE stock_quotes SET volatility_bps = 15, reference_price = 14200.00 WHERE symbol = 'GOOGL';
UPDATE stock_quotes SET volatility_bps = 12, reference_price = 38500.00 WHERE symbol = 'MSFT';
UPDATE stock_quotes SET volatility_bps = 24, reference_price = 24500.00 WHERE symbol = 'TSLA';
