import { ledger } from '../crm/sales';
import { available } from '../crm/preferences';
import { profiles, segmentCondition } from '../reports/buyers';
import { placed } from '../reports/commerce';

// Contact data never leaves the resolver. Reuse the profile's exact contact validators.
export const audienceQuery = `
    ${profiles}, members AS (SELECT id FROM profiles WHERE ${segmentCondition})
    SELECT count(*) OVER ()::int AS population,
        CASE WHEN opt."after" AND $11 = 'email' THEN c."emailAddress" END AS "emailAddress",
        CASE WHEN opt."after" AND $11 = 'whatsapp' THEN c."phoneNumber" END AS "phoneNumber"
    FROM members m JOIN customer c ON c.id = m.id
    LEFT JOIN "user" u ON u.id = c."userId" AND u.verified AND u."deletedAt" IS NULL
    LEFT JOIN LATERAL (
        SELECT "after" FROM mudan_preference_event
        WHERE "customerId" = m.id AND medium = $11 AND "channelId" = $1
        ORDER BY id DESC LIMIT 1
    ) opt ON u.id IS NOT NULL`;

export function estimate(
    rows: { population: number; emailAddress: string | null; phoneNumber: string | null }[],
    medium: string,
) {
    const eligible =
        medium === 'email' || medium === 'whatsapp'
            ? rows.filter((r) => available({ emailAddress: r.emailAddress ?? '', phoneNumber: r.phoneNumber }, medium))
                  .length
            : null;
    return { population: rows[0]?.population ?? 0, eligible };
}

// A redemption is a native promotion relation AND the code on a non-cancelled sale.
// It may overlap the link cohort, or belong to a different campaign entirely.
export const performance = `
    WITH placed AS (
        ${placed} AND o."orderPlacedAt" >= $3::timestamptz AND o."orderPlacedAt" < $4::timestamptz
    ), ${ledger}, attributed AS (
        SELECT o.*, r.paid, r.refunded
        FROM placed o JOIN mudan_campaign_link l ON l."orderId" = o.id
        LEFT JOIN receipts r ON r."orderId" = o.id
        WHERE l."channelId" = $1 AND l."campaignId" = $5
    )
    SELECT count(*) FILTER (WHERE sale)::int AS orders,
        coalesce(sum(value) FILTER (WHERE sale),0)::text AS value,
        coalesce(sum(refunded),0)::text AS refunded,
        coalesce(sum(paid-refunded),0)::text AS net,
        (SELECT count(DISTINCT p.id)::int FROM placed p
            JOIN order_promotions_promotion op ON op."orderId" = p.id
            JOIN "order" o ON o.id = p.id
            WHERE p.sale AND op."promotionId" = $6
                AND lower($7::text) = ANY(string_to_array(lower(o."couponCodes"),','))) AS redemptions
    FROM attributed`;
