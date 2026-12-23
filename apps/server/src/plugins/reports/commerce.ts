import { ledger, placedOrder } from '../crm/sales';

// PostgreSQL timestamp columns in this installation hold local wall time, as
// written by pg. Compare instants and bucket only after conversion to Mogadishu.
export const placed = `
    SELECT o.id, o."customerId" buyer, o."orderPlacedAt"::timestamptz at_time,
        o.state <> 'Cancelled' sale, o."subTotalWithTax"::bigint + o."shippingWithTax" value
    FROM "order" o JOIN order_channels_channel oc ON oc."orderId" = o.id
    WHERE oc."channelId" = $1 AND o."currencyCode" = $2 AND ${placedOrder}`;

export const windows = `periods(current_period, starts, ends) AS (
    VALUES (true, $3::timestamptz, $4::timestamptz), (false, $5::timestamptz, $6::timestamptz)
)`;

export const sales = `
    WITH ${windows}, placed AS (
        ${placed} AND o."orderPlacedAt" >= $5::timestamptz AND o."orderPlacedAt" < $4::timestamptz
    ), ${ledger}, daily AS (
        SELECT current_period, (o.at_time AT TIME ZONE 'Africa/Mogadishu')::date AS day,
            count(*) FILTER (WHERE sale) AS orders,
            coalesce(sum(value) FILTER (WHERE sale), 0) AS value,
            coalesce(sum(r.paid), 0) paid, coalesce(sum(r.refunded), 0) refunded
        FROM placed o JOIN periods ON at_time >= starts AND at_time < ends
        LEFT JOIN receipts r ON r."orderId" = o.id
        GROUP BY current_period, day
    ), totals AS (
        SELECT current_period, coalesce(sum(orders),0) orders, coalesce(sum(value),0) value,
            coalesce(sum(paid),0) paid, coalesce(sum(refunded),0) refunded
        FROM periods LEFT JOIN daily USING (current_period) GROUP BY current_period
    )
    SELECT (SELECT json_agg(json_build_object('orders', orders, 'value', value::text,
        'paid', paid::text, 'refunded', refunded::text, 'net', (paid-refunded)::text,
        'average', trim_scale(value / nullif(orders,0))::text) ORDER BY current_period DESC)
        FROM totals) AS totals,
        (SELECT json_agg(json_build_object('day', d::date::text, 'value', coalesce(value,0)::text,
            'net', (coalesce(paid,0)-coalesce(refunded,0))::text) ORDER BY d)
        FROM generate_series(($3::timestamptz AT TIME ZONE 'Africa/Mogadishu')::date::timestamp,
            $7::date::timestamp, interval '1 day') d
        LEFT JOIN daily ON day = d::date AND current_period) AS trend`;

export const bags = `
    WITH bags AS (
        SELECT o.id, o."updatedAt" <= $3::timestamptz - $4 * interval '1 hour' idle,
            o."subTotalWithTax"::bigint + o."shippingWithTax" value
        FROM "order" o JOIN order_channels_channel oc ON oc."orderId" = o.id
        WHERE oc."channelId" = $1 AND o."currencyCode" = $2
            AND o.active AND o."orderPlacedAt" IS NULL AND o.state <> 'Draft'
            AND o.type IN ('Regular','Aggregate') AND o."aggregateOrderId" IS NULL
            AND EXISTS (SELECT FROM order_line l WHERE l."orderId" = o.id AND l.quantity > 0)
    )
    SELECT count(*) AS active, count(*) FILTER (WHERE idle) AS idle,
        coalesce(sum(value) FILTER (WHERE idle),0)::text AS value FROM bags`;

// Mirror OrderLine.proratedLinePriceWithTax with the installed default money
// strategy. Order-wide adjustments use the original quantity if units were
// removed. Quotes are scaled once and absolute tax uses its stored basis.
export const products = `
    WITH placed AS (
        ${placed} AND o.state <> 'Cancelled'
            AND o."orderPlacedAt" >= $3::timestamptz AND o."orderPlacedAt" < $4::timestamptz
    ), lines AS (
        SELECT l."orderId", l.quantity, l."productVariantId" variant,
            l."listPriceIncludesTax" inclusive, taxes.*,
            CASE WHEN l."quotedLinePrice" IS NOT NULL AND l."quotedQuantity" > 0
                THEN greatest(0, l."quotedLinePrice"::numeric * l.quantity / l."quotedQuantity" + discount)
                ELSE l."listPrice"::numeric * l.quantity + discount END basis
        FROM placed o JOIN order_line l ON l."orderId" = o.id AND l.quantity > 0
        CROSS JOIN LATERAL (
            SELECT coalesce(sum(a.amount * l.quantity / CASE WHEN a.type = 'PROMOTION' THEN l.quantity
                ELSE greatest(l.quantity,l."orderPlacedQuantity") END),0) AS discount
            FROM jsonb_to_recordset(l.adjustments::jsonb) a(type text, amount numeric)
        ) adjustments
        CROSS JOIN LATERAL (
            SELECT coalesce(sum(t."taxRate"),0) AS rate,
                CASE WHEN bool_and(t.amount IS NOT NULL AND t."taxBase" IS NOT NULL)
                THEN sum(t.amount) / nullif((l."taxLines"::jsonb->0->>'taxBase')::numeric,0) END AS share
            FROM jsonb_to_recordset(l."taxLines"::jsonb) t("taxRate" numeric, amount numeric, "taxBase" numeric)
        ) taxes
    ), visible AS (
        SELECT v.id AS variant, p.id product, v.sku
        FROM product_variant v JOIN product p ON p.id = v."productId"
        JOIN product_variant_channels_channel vc ON vc."productVariantId" = v.id AND vc."channelId" = $1
        JOIN product_channels_channel pc ON pc."productId" = p.id AND pc."channelId" = $1
        WHERE v."deletedAt" IS NULL AND p."deletedAt" IS NULL
    ), ranked AS (
        SELECT v.product, CASE WHEN $5::int IS NOT NULL THEN v.variant END AS variant,
            sum(l.quantity) units, count(DISTINCT l."orderId") orders,
            sum(CASE WHEN inclusive THEN round(basis)
                WHEN share IS NOT NULL THEN round(basis) + round(round(basis) * share)
                ELSE round(basis * (1+rate/100)) END)::text AS value
        FROM lines l LEFT JOIN visible v USING (variant)
        WHERE $5::int IS NULL OR v.product = $5
        GROUP BY 1,2 ORDER BY units DESC, 1,2 LIMIT 11 OFFSET $6
    )
    SELECT r.product AS "productId", r.variant AS "variantId", v.sku,
        coalesce(vt.name,pt.name,'Unavailable product') AS name, r.units, r.orders, r.value
    FROM ranked r LEFT JOIN product_translation pt ON pt."baseId" = r.product AND pt."languageCode" = 'en'
    LEFT JOIN visible v ON v.variant = r.variant
    LEFT JOIN product_variant_translation vt ON vt."baseId" = r.variant AND vt."languageCode" = 'en'
    ORDER BY r.units DESC, r.product, r.variant`;
