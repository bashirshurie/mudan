import { Order, RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { z } from 'zod';

export const slug = z
    .string()
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const reference = z.coerce
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .refine((s) => Number(s) <= 2147483647);
const line = (length: number) => z.string().trim().min(1).max(length);
const copy = z.object({ title: line(100), message: line(500), cta: line(50) });
export const audiences = ['ALL', 'FIRST', 'ONE', 'REPEAT', 'HIGH', 'INACTIVE'] as const;
export const media = ['email', 'whatsapp', 'social', 'search'] as const;
const schema = z.object({
    id: reference.nullish(),
    revision: z.number().int().positive().nullish(),
    slug,
    name: line(100),
    objective: line(250),
    audience: z.enum(audiences),
    medium: z.enum(media),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    mode: z.enum(['Draft', 'Enabled', 'Paused', 'Archived']),
    en: copy,
    so: copy,
    destination: z
        .string()
        .max(200)
        .regex(/^\/(?:search|(?:product|collection)\/[a-z0-9]+(?:-[a-z0-9]+)*)$/),
    assetId: reference.nullish(),
    promotionId: reference.nullish(),
    publicCoupon: z.boolean(),
});

export function parseCampaign(input: unknown) {
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new UserInputError('Check campaign field: ' + parsed.error.issues[0].path.join('.'));
    const data = parsed.data;
    if (!(Date.parse(data.startsAt) < Date.parse(data.endsAt))) throw new UserInputError('End must be after start.');
    if (!!data.id !== !!data.revision) throw new UserInputError('Refresh the campaign before saving.');
    return data;
}

export type Campaign = Omit<z.infer<typeof schema>, 'startsAt' | 'endsAt' | 'id'> & {
    startsAt: Date;
    endsAt: Date;
    id: number;
    channelId: number;
};

export function status(c: Pick<Campaign, 'mode' | 'startsAt' | 'endsAt'>, now = new Date()) {
    if (c.mode === 'Archived' || c.mode === 'Draft') return c.mode;
    if (c.endsAt <= now) return 'Ended';
    if (c.mode === 'Paused') return 'Paused';
    return c.startsAt > now ? 'Scheduled' : 'Active';
}

export const active = `c.mode = 'Enabled' AND c."startsAt" <= statement_timestamp()
    AND c."endsAt" > statement_timestamp()`;

// Both languages must address the same visible, channel-assigned product or collection.
export const destinations = `
    SELECT '/search' AS target, 'Shop all' AS label
    UNION ALL
    SELECT '/product/'||t.slug, t.name FROM product p
    JOIN product_channels_channel pc ON pc."productId" = p.id AND pc."channelId" = $1
    JOIN product_translation t ON t."baseId" = p.id AND t."languageCode" = 'en'
    JOIN product_translation s ON s."baseId" = p.id AND s."languageCode" = 'so' AND s.slug = t.slug
    WHERE p.enabled AND p."deletedAt" IS NULL
    UNION ALL
    SELECT '/collection/'||t.slug, t.name FROM collection c
    JOIN collection_channels_channel cc ON cc."collectionId" = c.id AND cc."channelId" = $1
    JOIN collection_translation t ON t."baseId" = c.id AND t."languageCode" = 'en'
    JOIN collection_translation s ON s."baseId" = c.id AND s."languageCode" = 'so' AND s.slug = t.slug
    WHERE NOT c."isRoot" AND NOT c."isPrivate"`;

export const images = `SELECT a.id, a.preview FROM asset a
    JOIN asset_channels_channel ac ON ac."assetId" = a.id AND ac."channelId" = $1
    WHERE a.type = 'IMAGE'`;

export const promotions = `SELECT p.id, t.name, p.enabled, p."startsAt", p."endsAt", p."couponCode"
    FROM promotion p JOIN promotion_channels_channel pc ON pc."promotionId" = p.id AND pc."channelId" = $1
    LEFT JOIN promotion_translation t ON t."baseId" = p.id AND t."languageCode" = 'en'
    WHERE p."deletedAt" IS NULL`;

export async function published(db: TransactionalConnection, ctx: RequestContext, code: string) {
    if (!slug.safeParse(code).success) return null;
    const [row] = await db.getRepository(ctx, Order).query(
        `
        SELECT c.*, a.preview FROM mudan_campaign c JOIN (${destinations}) d ON d.target = c.destination
        LEFT JOIN (${images}) a ON a.id = c."assetId"
        WHERE c."channelId" = $1 AND c.slug = $2 AND ${active}`,
        [ctx.channelId, code],
    );
    return row as (Campaign & { preview?: string }) | undefined;
}

export const selectLink = `
    INSERT INTO mudan_campaign_link ("channelId","campaignId",medium,"sessionId","bagId","selectedAt")
    SELECT c."channelId", c.id, c.medium, s.id, $5, statement_timestamp()
    FROM mudan_campaign c JOIN session s ON s.id = $3 AND (s."apiType" = 'shop' OR s."userId" IS NULL)
    WHERE c."channelId" = $1 AND c.id = $2 AND ${active}
        AND s."userId" IS NOT DISTINCT FROM $4::int AND s."activeChannelId" = $1
        AND NOT s.invalidated AND s.expires > now()
    ON CONFLICT ("sessionId","channelId") DO UPDATE SET
        "campaignId" = EXCLUDED."campaignId", "selectedAt" = EXCLUDED."selectedAt",
        "bagId" = EXCLUDED."bagId", medium = EXCLUDED.medium
    RETURNING "campaignId"`;

// Consume once inside placeDemoOrder's transaction. Even a stale selection is spent.
// With no bag yet, accept only a new order made after selection in this session.
export const freezeLink = `
    WITH pending AS (
        DELETE FROM mudan_campaign_link WHERE "sessionId" = $1 AND "channelId" = $2 RETURNING *
    )
    INSERT INTO mudan_campaign_link ("orderId","channelId","campaignId",medium)
    SELECT o.id, c."channelId", c.id, l.medium FROM pending l
    JOIN mudan_campaign c ON c.id = l."campaignId" AND c."channelId" = l."channelId"
    JOIN session s ON s.id = l."sessionId" AND (s."apiType" = 'shop' OR s."userId" IS NULL)
    JOIN "order" o ON o.id = $3 AND o."orderPlacedAt" IS NOT NULL AND NOT o.active
    JOIN order_channels_channel oc ON oc."orderId" = o.id AND oc."channelId" = c."channelId"
    WHERE ${active} AND NOT s.invalidated AND s.expires > now()
        AND s."userId" IS NOT DISTINCT FROM $4::int AND s."activeChannelId" = $2
        AND l."selectedAt" > statement_timestamp() - interval '24 hours'
        AND (l."bagId" = o.id OR (l."bagId" IS NULL AND o."createdAt" >= l."selectedAt"))
    ON CONFLICT ("orderId") DO NOTHING`;
