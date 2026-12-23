import { ledger } from '../crm/sales';
import { placed, windows } from './commerce';

const customers = `
    SELECT c.id, u.id IS NOT NULL registered
    FROM customer c JOIN customer_channels_channel cc ON cc."customerId" = c.id AND cc."channelId" = $1
    LEFT JOIN "user" u ON u.id = c."userId" AND u."deletedAt" IS NULL
    WHERE c."deletedAt" IS NULL`;

// Use channel membership at refresh time. Keep unlinked sales in store
// figures, but never manufacture identities from names or contact details.
export const profiles = `
    WITH ${windows}, customers AS (${customers}), placed AS (
        ${placed} AND o."orderPlacedAt" <= $7::timestamptz
    ), ${ledger}, history AS (
        SELECT o.*, coalesce(r.paid-r.refunded,0) net
        FROM placed o JOIN customers c ON c.id = o.buyer LEFT JOIN receipts r ON r."orderId" = o.id
    ), sequence AS (
        SELECT buyer, at_time, row_number() OVER chronology AS n, lead(at_time) OVER chronology AS second
        FROM history WHERE sale WINDOW chronology AS (PARTITION BY buyer ORDER BY at_time, id)
    ), lifetime AS (
        SELECT h.buyer, s.at_time AS first, s.second,
            count(*) FILTER (WHERE sale) orders, max(h.at_time) FILTER (WHERE sale) AS latest,
            sum(h.net) net, sum(h.net) FILTER (WHERE h.at_time >= s.at_time
                AND h.at_time < s.at_time + interval '2160 hours') AS early,
            count(*) FILTER (WHERE sale AND h.at_time >= $3 AND h.at_time < $4) AS recent,
            count(*) FILTER (WHERE sale AND h.at_time >= $5 AND h.at_time < $6) AS prior
        FROM history h LEFT JOIN sequence s ON s.buyer = h.buyer AND s.n = 1
        GROUP BY h.buyer, s.at_time, s.second
    ), profiles AS (
        SELECT c.*, first, second, latest, coalesce(orders,0) orders, coalesce(net,0) net,
            coalesce(net,0) >= $8::numeric AS high,
            ($7::timestamptz AT TIME ZONE 'Africa/Mogadishu')::date -
                (latest AT TIME ZONE 'Africa/Mogadishu')::date >= $9::int AS inactive,
            recent, prior, early
        FROM customers c LEFT JOIN lifetime l ON l.buyer = c.id
    )`;

export const segmentCondition = `CASE $10::text
    WHEN 'ALL' THEN true
    WHEN 'PERIOD' THEN recent > 0 WHEN 'FIRST' THEN recent > 0 AND first >= $3
    WHEN 'RETURNING' THEN recent > 0 AND first < $3 WHEN 'WITHIN' THEN recent >= 2
    WHEN 'NONE' THEN orders = 0 WHEN 'ONE' THEN orders = 1 WHEN 'REPEAT' THEN orders >= 2
    WHEN 'HIGH' THEN high WHEN 'INACTIVE' THEN inactive END`;

export const buyers = `
    ${profiles}, stats AS (
        SELECT current_period, count(*) FILTER (WHERE n > 0) AS buyers,
            count(*) FILTER (WHERE n > 0 AND first >= starts) AS "firstTime",
            count(*) FILTER (WHERE n > 0 AND first < starts) AS returning,
            count(*) FILTER (WHERE n >= 2) AS repeat,
            trim_scale(avg(net) FILTER (WHERE n > 0))::text AS mean
        FROM periods LEFT JOIN profiles ON true
        CROSS JOIN LATERAL (SELECT CASE WHEN current_period THEN recent ELSE prior END AS n) period_count
        GROUP BY current_period
    ), cohorts AS (
        SELECT date_trunc('month', first AT TIME ZONE 'Africa/Mogadishu') AS month,
            first + interval '720 hours' <= $7 AS mature,
            second <= first + interval '720 hours' AS retained
        FROM profiles WHERE first >= $3 AND first < $4
    ), retention AS (
        SELECT to_char(month,'YYYY-MM') AS month,
            month > ($4::timestamptz AT TIME ZONE 'Africa/Mogadishu') - interval '1 month'
                OR month < ($3::timestamptz AT TIME ZONE 'Africa/Mogadishu') AS partial,
            count(*) FILTER (WHERE mature AND retained) AS retained,
            count(*) FILTER (WHERE mature) AS eligible, count(*) FILTER (WHERE NOT mature) AS waiting
        FROM cohorts GROUP BY month
    ), estimate AS (
        SELECT count(*) AS sample, CASE WHEN count(*) >= 30 THEN trim_scale(avg(early))::text END AS estimate
        FROM profiles WHERE first + interval '2160 hours' <= $7
    ), members AS (
        SELECT id, registered, orders, latest, net::text AS value
        FROM profiles WHERE ${segmentCondition}
        ORDER BY net DESC, id LIMIT 11 OFFSET $11
    )
    SELECT (SELECT json_agg(s ORDER BY current_period DESC) FROM stats s) AS totals,
        (SELECT count(*) FROM placed o LEFT JOIN customers c ON c.id = o.buyer
            WHERE c.id IS NULL AND o.sale AND o.at_time >= $3 AND o.at_time < $4) AS unattributed,
        (SELECT coalesce(json_agg(r ORDER BY month),'[]') FROM retention r) AS retention,
        (SELECT sample FROM estimate) AS sample, (SELECT estimate FROM estimate) AS estimate,
        count(*) FILTER (WHERE orders = 0) AS none, count(*) FILTER (WHERE orders = 1) AS one,
        count(*) FILTER (WHERE orders >= 2) AS repeat, count(*) FILTER (WHERE high) AS high,
        count(*) FILTER (WHERE inactive) AS inactive,
        (SELECT coalesce(json_agg(m ORDER BY value::numeric DESC,id),'[]') FROM members m) AS members
    FROM profiles`;

export const preferences = `
    WITH customers AS (${customers}), effective AS (
        SELECT DISTINCT ON ("customerId", medium) "customerId", medium, "after" AS choice
        FROM mudan_preference_event WHERE "channelId" = $1
        ORDER BY "customerId", medium, id DESC
    )
    SELECT m.medium, count(c.id) AS customers, count(*) FILTER (WHERE choice) AS "optedIn",
        count(*) FILTER (WHERE NOT choice) AS "optedOut",
        count(c.id) FILTER (WHERE choice IS NULL) AS "noChoice"
    FROM (VALUES ('email'), ('whatsapp')) m(medium)
    LEFT JOIN customers c ON true
    LEFT JOIN effective e ON e."customerId" = c.id AND e.medium = m.medium
    GROUP BY m.medium ORDER BY m.medium`;

export const favorites = `
    WITH customers AS (${customers}), popular AS (
        SELECT f."productId", count(DISTINCT f."customerId") savers
        FROM mudan_favorite f JOIN customers c ON c.id = f."customerId"
        JOIN product_channels_channel pc ON pc."productId" = f."productId" AND pc."channelId" = $1
        JOIN product p ON p.id = f."productId" AND p."deletedAt" IS NULL
        WHERE f."channelId" = $1 GROUP BY f."productId"
        HAVING count(DISTINCT f."customerId") >= 3
        ORDER BY savers DESC, f."productId" LIMIT 11 OFFSET $2
    )
    SELECT f.*, coalesce(t.name, 'Product') AS name FROM popular f
    LEFT JOIN product_translation t ON t."baseId" = f."productId" AND t."languageCode" = 'en'
    ORDER BY savers DESC, f."productId"`;
