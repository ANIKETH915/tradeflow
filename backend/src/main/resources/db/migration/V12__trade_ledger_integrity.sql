-- Only a sale can realize profit or loss.
ALTER TABLE paper_trades ADD CONSTRAINT ck_trades_buy_realizes_nothing
    CHECK (side = 'SELL' OR realized_pnl = 0);
