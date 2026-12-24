-- PostgreSQL-specific: replaces the unnamed V7 checks with named ones that cover the wider lifecycle.
-- Additive for existing rows. Orders placed before this migration keep a zero reservation and are
-- still checked against available cash or shares when they trigger, exactly as before.
ALTER TABLE conditional_orders
    DROP CONSTRAINT conditional_orders_order_type_check,
    DROP CONSTRAINT conditional_orders_status_check,
    DROP CONSTRAINT conditional_orders_check,
    ALTER COLUMN order_type TYPE VARCHAR(16),
    ADD COLUMN reserved_cash NUMERIC(19, 2) NOT NULL DEFAULT 0,
    ADD COLUMN reserved_quantity INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN limit_price NUMERIC(19, 2),
    ADD COLUMN trail_amount NUMERIC(19, 2),
    ADD COLUMN trail_percent NUMERIC(5, 2),
    ADD COLUMN high_water_price NUMERIC(19, 2),
    ADD COLUMN triggered_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN time_in_force VARCHAR(3) NOT NULL DEFAULT 'GTC',
    ADD COLUMN expires_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN exit_plan_id UUID,
    ADD COLUMN request_fingerprint VARCHAR(255);

ALTER TABLE conditional_orders
    ADD CONSTRAINT ck_orders_type CHECK (
        order_type IN ('LIMIT_BUY', 'LIMIT_SELL', 'STOP_LOSS', 'STOP_LIMIT', 'TRAILING_STOP')),
    -- A buy can only reserve its worst-case cost; a sell can only reserve its own shares.
    ADD CONSTRAINT ck_orders_reservation CHECK (
        (order_type = 'LIMIT_BUY' AND reserved_quantity = 0
            AND (reserved_cash = 0 OR reserved_cash = quantity * target_price))
        OR (order_type <> 'LIMIT_BUY' AND reserved_cash = 0
            AND (reserved_quantity = 0 OR reserved_quantity = quantity))),
    ADD CONSTRAINT ck_orders_stop_limit CHECK (
        (order_type = 'STOP_LIMIT' AND limit_price IS NOT NULL
            AND limit_price > 0 AND limit_price <= target_price)
        OR (order_type <> 'STOP_LIMIT' AND limit_price IS NULL AND triggered_at IS NULL)),
    ADD CONSTRAINT ck_orders_trailing CHECK (
        (order_type = 'TRAILING_STOP' AND high_water_price IS NOT NULL AND high_water_price > 0
            AND ((trail_amount IS NOT NULL AND trail_amount > 0 AND trail_percent IS NULL)
                OR (trail_percent IS NOT NULL AND trail_percent > 0 AND trail_percent < 100
                    AND trail_amount IS NULL)))
        OR (order_type <> 'TRAILING_STOP' AND high_water_price IS NULL
            AND trail_amount IS NULL AND trail_percent IS NULL)),
    ADD CONSTRAINT ck_orders_expiry CHECK (
        (time_in_force = 'GTC' AND expires_at IS NULL)
        OR (time_in_force IN ('DAY', 'GTD') AND expires_at IS NOT NULL)),
    ADD CONSTRAINT ck_orders_lifecycle CHECK (
        (status = 'PENDING' AND completed_at IS NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NULL)
        OR (status = 'FILLED' AND completed_at IS NOT NULL AND trade_id IS NOT NULL
            AND execution_price IS NOT NULL AND rejection_reason IS NULL)
        OR (status = 'REJECTED' AND completed_at IS NOT NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NOT NULL)
        OR (status = 'CANCELLED' AND completed_at IS NOT NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NULL)
        OR (status = 'EXPIRED' AND completed_at IS NOT NULL AND trade_id IS NULL
            AND execution_price IS NULL AND rejection_reason IS NULL AND expires_at IS NOT NULL));

-- Reservation totals are read under the account lock on every trade; keep them independent of history size.
CREATE INDEX idx_orders_pending_owner ON conditional_orders (trader_id, symbol) WHERE status = 'PENDING';
