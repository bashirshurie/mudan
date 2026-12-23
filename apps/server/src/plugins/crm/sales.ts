/** One row per placed sale. A later cancellation removes the sale from the
 * count, but its original settlement and any actual refunds still reconcile. */
export const salesSummary = `
    WITH placed AS (
        SELECT o.id, o.code, o.state, o."currencyCode", o."orderPlacedAt"
        FROM "order" o
        JOIN order_channels_channel oc ON oc."orderId" = o.id
        WHERE o."customerId" = $1 AND oc."channelId" = $2
            AND NOT o.active AND o."orderPlacedAt" IS NOT NULL AND o.state <> 'Draft'
            AND o.type IN ('Regular','Aggregate') AND o."aggregateOrderId" IS NULL
    ), sales AS (
        SELECT * FROM placed WHERE state <> 'Cancelled'
    ), collected AS (
        SELECT o."currencyCode", sum(p.amount - coalesce(r.total,0))::text AS amount
        FROM placed o JOIN payment p ON p."orderId" = o.id AND p.state = 'Settled'
        LEFT JOIN LATERAL (
            SELECT sum(total) AS total FROM refund
            WHERE "paymentId" = p.id AND state = 'Settled'
        ) r ON true
        GROUP BY o."currencyCode"
    )
    SELECT (SELECT count(*)::int FROM sales) AS count,
        (SELECT row_to_json(recent) FROM (
            SELECT id, code, state FROM sales ORDER BY "orderPlacedAt" DESC, id DESC LIMIT 1
        ) recent) AS latest,
        coalesce((SELECT json_agg(collected ORDER BY "currencyCode") FROM collected),'[]') AS payments
`;
