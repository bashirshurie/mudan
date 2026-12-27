import { z } from 'zod';
import { interpret, normalize, pieces, Settings } from './intent';

const id = z.string().regex(/^[1-9]\d{0,9}$/);
export const catalogInput = z.strictObject({
    text: z.string().max(240).default(''),
    collection: z.string().max(128).optional(),
    ids: z.array(id).max(100).optional(),
    page: z.int().min(1).max(1000000).default(1),
    take: z.int().min(1).max(24).default(12),
    sort: z.enum(['', 'newest', 'price-asc', 'price-desc', 'name-asc', 'name-desc']).default(''),
    facets: z.array(z.array(id).min(1).max(64)).max(3).default([]),
    prices: z.array(z.enum(['under','middle','over'])).max(3).default([]),
});
export type CatalogInput = z.infer<typeof catalogInput>;

// The Vendure index is variant-based. Restrict each row first, then sort grouped products.
// A counted CTE also lets an out-of-range page clamp to the last non-empty page.
export function pageQuery(channel: string, lang: string, currency: string, input: CatalogInput, synonyms: Settings['synonyms']) {
    const values: unknown[] = [channel, lang, currency, input.take, input.page];
    function bind(value: unknown) {
        values.push(value);
        return '$' + values.length;
    }
    const where = ['s."channelId"=$1', 's."languageCode"=$2', 's.enabled'];
    const raw = input.text.trim();
    const {filters: f, ambiguous} = interpret(raw, {}, synonyms);
    if (input.collection) where.push(bind(input.collection) + `=ANY(string_to_array(s."collectionSlugs",','))`);
    const featured = input.ids && bind(input.ids);
    if (featured) where.push(`p.id::text=ANY(${featured}::text[])`);
    const facetIds = `string_to_array(s."facetValueIds",',')`;
    for (const ids of input.facets) where.push(`EXISTS (
        SELECT 1 FROM facet_value fv JOIN facet fa ON fa.id=fv."facetId" AND NOT fa."isPrivate"
        JOIN facet_channels_channel fc ON fc."facetId"=fa.id AND fc."channelId"=$1
        JOIN facet_value_channels_channel vc ON vc."facetValueId"=fv.id AND vc."channelId"=$1
        WHERE fv.id::text=ANY(${facetIds}) AND fv.id::text=ANY(${bind(ids)}::text[])
    )`);
    for (const key of ['category','color','size'] as const) {
        if (f[key]) where.push(`EXISTS (
            SELECT 1 FROM facet_value fv JOIN facet fa ON fa.id=fv."facetId" AND NOT fa."isPrivate"
            JOIN facet_channels_channel fc ON fc."facetId"=fa.id AND fc."channelId"=$1
            JOIN facet_value_channels_channel vc ON vc."facetValueId"=fv.id AND vc."channelId"=$1
            WHERE fa.code=${bind('mudan-'+key)} AND fv.code=${bind(f[key])} AND fv.id::text=ANY(${facetIds})
        )`);
    }
    if (input.prices.length) where.push(`(CASE WHEN s."priceWithTax"<3000 THEN 'under'
        WHEN s."priceWithTax">6000 THEN 'over' ELSE 'middle' END)=ANY(${bind(input.prices)}::text[])`);
    if (f.min) where.push('s."priceWithTax"'+(f.min.inclusive ? '>=' : '>')+bind(f.min.value));
    if (f.max) where.push('s."priceWithTax"'+(f.max.inclusive ? '<=' : '<')+bind(f.max.value));
    if (f.available) where.push('s."inStock"');
    // Stable slugs preserve old lookup terms. Also accept words from either storefront translation.
    const term = ambiguous || !Object.keys(f).length ? normalize(raw) : f.term;
    if (raw && !term && (ambiguous || !Object.keys(f).length)) where.push('FALSE');
    if (term) {
        const words = term.split(/\s+/);
        if (words.length > 12) where.push('FALSE');
        else where.push(`EXISTS (SELECT 1 FROM product_translation pt
            WHERE pt."baseId"=p.id AND pt."languageCode" IN ('en','so') AND ${words.map(word =>
                `strpos(lower(pt.name || ' ' || replace(pt.slug,'-',' ') || ' ' || pt.slug),${bind(word)})>0`
            ).join(' AND ')})`);
    }
    const sort = input.sort || f.sort;
    const order = sort === 'price-asc' ? 'price ASC' : sort === 'price-desc' ? 'price DESC'
        : sort === 'name-asc' ? 'name ASC' : sort === 'name-desc' ? 'name DESC'
        : featured && !sort ? `array_position(${featured}::text[],id)` : 'created DESC';
    const sql = `WITH grouped AS (
        SELECT p.id::text id, p."createdAt" created, min(s."productName") AS name,
               min(s."priceWithTax") AS price, array_agg(s."productVariantId"::text ORDER BY s."productVariantId") variants
        FROM search_index_item s
        JOIN product p ON p.id=s."productId" AND p.enabled AND p."deletedAt" IS NULL
        JOIN product_variant v ON v.id=s."productVariantId" AND v."productId"=p.id AND v.enabled AND v."deletedAt" IS NULL
        JOIN product_channels_channel pc ON pc."productId"=p.id AND pc."channelId"=$1
        JOIN product_variant_channels_channel vc ON vc."productVariantId"=v.id AND vc."channelId"=$1
        JOIN product_variant_price vp ON vp."variantId"=v.id AND vp."channelId"=$1 AND vp."currencyCode"=$3
        WHERE ${where.join(' AND ')}
        GROUP BY p.id,p."createdAt"
    ), totals AS (SELECT count(*)::int total FROM grouped)
    SELECT id,variants,total FROM grouped CROSS JOIN totals
    ORDER BY ${order}, id::int
    LIMIT $4::int OFFSET (SELECT least($5::int-1,greatest(0,(total-1)/$4::int))*$4::int FROM totals)`;
    return {sql, values, parts: raw && !ambiguous ? pieces(f, lang === 'so') : []};
}
