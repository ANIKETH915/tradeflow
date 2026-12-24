-- Orders that were already pending before V10 hold nothing, so newer orders could use the cash or
-- shares they depend on. Give each account's unreserved orders a hold, oldest first, from what is
-- still available. Balances, holdings, trades, prices and order status are not touched.
--
-- An order the account cannot cover stays pending without a hold. It never uses resources held by
-- another order: when it triggers it is checked against what is available, and it is rejected with a
-- reason if that is not enough. Its owner can still edit it (which takes a hold) or cancel it.
--
-- Row locks follow the application's order: account first, then its orders.
DO $$
DECLARE
    account RECORD;
    pending RECORD;
    available NUMERIC;
BEGIN
    FOR account IN
        SELECT a.trader_id FROM paper_accounts a
        WHERE EXISTS (SELECT 1 FROM conditional_orders o
                      WHERE o.trader_id = a.trader_id AND o.status = 'PENDING'
                        AND o.reserved_cash = 0 AND o.reserved_quantity = 0)
        ORDER BY a.trader_id
    LOOP
        PERFORM 1 FROM paper_accounts WHERE trader_id = account.trader_id FOR UPDATE;
        FOR pending IN
            SELECT id, symbol, order_type, quantity, target_price FROM conditional_orders
            WHERE trader_id = account.trader_id AND status = 'PENDING'
              AND reserved_cash = 0 AND reserved_quantity = 0
              AND (expires_at IS NULL OR expires_at > now())
            ORDER BY created_at, id
            FOR UPDATE
        LOOP
            IF pending.order_type = 'LIMIT_BUY' THEN
                SELECT a.cash_balance - COALESCE((
                    SELECT SUM(o.reserved_cash) FROM conditional_orders o
                    WHERE o.trader_id = account.trader_id AND o.status = 'PENDING'
                      AND (o.expires_at IS NULL OR o.expires_at > now())), 0)
                INTO available FROM paper_accounts a WHERE a.trader_id = account.trader_id;
                IF pending.quantity * pending.target_price <= available THEN
                    UPDATE conditional_orders SET reserved_cash = quantity * target_price
                    WHERE trader_id = account.trader_id AND id = pending.id;
                END IF;
            ELSE
                -- Both legs of an exit plan share one hold, so each plan counts once.
                SELECT COALESCE((SELECT h.quantity FROM holdings h
                                 WHERE h.trader_id = account.trader_id AND h.symbol = pending.symbol), 0)
                     - COALESCE((SELECT SUM(r.held) FROM (
                           SELECT MAX(o.reserved_quantity) AS held FROM conditional_orders o
                           WHERE o.trader_id = account.trader_id AND o.symbol = pending.symbol
                             AND o.status = 'PENDING' AND (o.expires_at IS NULL OR o.expires_at > now())
                           GROUP BY COALESCE(o.exit_plan_id, o.id)) r), 0)
                INTO available;
                IF pending.quantity <= available THEN
                    UPDATE conditional_orders SET reserved_quantity = quantity
                    WHERE trader_id = account.trader_id AND id = pending.id;
                END IF;
            END IF;
        END LOOP;
    END LOOP;
END $$;
