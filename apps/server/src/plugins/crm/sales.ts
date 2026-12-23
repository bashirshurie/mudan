// Both CRM and reporting supply a scoped "placed" CTE. Cancelled orders keep
// their actual receipts. Reduce refunds per payment before summing per order.
export const placedOrder = `
    NOT o.active AND o."orderPlacedAt" IS NOT NULL AND o.state <> 'Draft'
    AND o.type IN ('Regular','Aggregate') AND o."aggregateOrderId" IS NULL`;

export const ledger = `
    settled AS (
        SELECT p.id, p."orderId", p.amount
        FROM placed o JOIN payment p ON p."orderId" = o.id WHERE p.state = 'Settled'
    ), refunds AS (
        SELECT r."paymentId", sum(r.total) AS amount
        FROM settled p JOIN refund r ON r."paymentId" = p.id WHERE r.state = 'Settled'
        GROUP BY r."paymentId"
    ), receipts AS (
        SELECT p."orderId", sum(p.amount) AS paid, coalesce(sum(r.amount), 0) AS refunded
        FROM settled p LEFT JOIN refunds r ON r."paymentId" = p.id
        GROUP BY p."orderId"
    )`;

export const salesSummary = `
    WITH placed AS (
        SELECT o.id, o.code, o.state, o."currencyCode", o."orderPlacedAt"
        FROM "order" o
        JOIN order_channels_channel oc ON oc."orderId" = o.id
        WHERE o."customerId" = $1 AND oc."channelId" = $2
            AND ${placedOrder}
    ), ${ledger}, sales AS (
        SELECT * FROM placed WHERE state <> 'Cancelled'
    ), collected AS (
        SELECT o."currencyCode", sum(r.paid - r.refunded)::text AS amount
        FROM placed o JOIN receipts r ON r."orderId" = o.id
        GROUP BY o."currencyCode"
    )
    SELECT (SELECT count(*)::int FROM sales) AS count,
        (SELECT row_to_json(recent) FROM (
            SELECT id, code, state FROM sales ORDER BY "orderPlacedAt" DESC, id DESC LIMIT 1
        ) recent) AS latest,
        coalesce((SELECT json_agg(collected ORDER BY "currencyCode") FROM collected),'[]') AS payments
`;
