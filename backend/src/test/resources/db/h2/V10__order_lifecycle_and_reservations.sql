-- Test-only H2 counterpart of db/postgresql/V10. H2 cannot name the V7 checks, so the empty table is rebuilt.
DROP TABLE conditional_orders;
CREATE TABLE conditional_orders (
    trader_id UUID NOT NULL REFERENCES paper_accounts(trader_id),
    id UUID NOT NULL,
    symbol VARCHAR(16) NOT NULL REFERENCES stock_quotes(symbol),
    order_type VARCHAR(16) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
    target_price NUMERIC(19, 2) NOT NULL CHECK (target_price > 0),
    status VARCHAR(9) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    trade_id UUID UNIQUE REFERENCES paper_trades(id),
    execution_price NUMERIC(19, 2) CHECK (execution_price > 0),
    rejection_reason VARCHAR(160),
    reserved_cash NUMERIC(19, 2) NOT NULL DEFAULT 0,
    reserved_quantity INTEGER NOT NULL DEFAULT 0,
    limit_price NUMERIC(19, 2),
    trail_amount NUMERIC(19, 2),
    trail_percent NUMERIC(5, 2),
    high_water_price NUMERIC(19, 2),
    triggered_at TIMESTAMP WITH TIME ZONE,
    time_in_force VARCHAR(3) NOT NULL DEFAULT 'GTC',
    expires_at TIMESTAMP WITH TIME ZONE,
    exit_plan_id UUID,
    request_fingerprint VARCHAR(255),
    PRIMARY KEY (trader_id, id),
    CONSTRAINT ck_orders_type CHECK (
        order_type IN ('LIMIT_BUY', 'LIMIT_SELL', 'STOP_LOSS', 'STOP_LIMIT', 'TRAILING_STOP')),
    -- A buy can only reserve its worst-case cost; a sell can only reserve its own shares.
    CONSTRAINT ck_orders_reservation CHECK (
        (order_type = 'LIMIT_BUY' AND reserved_quantity = 0
            AND (reserved_cash = 0 OR reserved_cash = quantity * target_price))
        OR (order_type <> 'LIMIT_BUY' AND reserved_cash = 0
            AND (reserved_quantity = 0 OR reserved_quantity = quantity))),
    CONSTRAINT ck_orders_stop_limit CHECK (
        (order_type = 'STOP_LIMIT' AND limit_price IS NOT NULL
            AND limit_price > 0 AND limit_price <= target_price)
        OR (order_type <> 'STOP_LIMIT' AND limit_price IS NULL AND triggered_at IS NULL)),
    CONSTRAINT ck_orders_trailing CHECK (
        (order_type = 'TRAILING_STOP' AND high_water_price IS NOT NULL AND high_water_price > 0
            AND ((trail_amount IS NOT NULL AND trail_amount > 0 AND trail_percent IS NULL)
                OR (trail_percent IS NOT NULL AND trail_percent > 0 AND trail_percent < 100
                    AND trail_amount IS NULL)))
        OR (order_type <> 'TRAILING_STOP' AND high_water_price IS NULL
            AND trail_amount IS NULL AND trail_percent IS NULL)),
    CONSTRAINT ck_orders_expiry CHECK (
        (time_in_force = 'GTC' AND expires_at IS NULL)
        OR (time_in_force IN ('DAY', 'GTD') AND expires_at IS NOT NULL)),
    CONSTRAINT ck_orders_lifecycle CHECK (
        (status = 'PENDING' AND completed_at IS NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NULL)
        OR (status = 'FILLED' AND completed_at IS NOT NULL AND trade_id IS NOT NULL
            AND execution_price IS NOT NULL AND rejection_reason IS NULL)
        OR (status = 'REJECTED' AND completed_at IS NOT NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NOT NULL)
        OR (status = 'CANCELLED' AND completed_at IS NOT NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NULL)
        OR (status = 'EXPIRED' AND completed_at IS NOT NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NULL AND expires_at IS NOT NULL))
);
CREATE INDEX conditional_orders_pending_idx ON conditional_orders(status, created_at, trader_id, id);
CREATE INDEX conditional_orders_owner_idx ON conditional_orders(trader_id, created_at);
