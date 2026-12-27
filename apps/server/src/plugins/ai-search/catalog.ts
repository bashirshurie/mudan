import { Inject, Injectable } from '@nestjs/common';
import { Channel, ProductVariantService, RequestContext, TransactionalConnection } from '@vendure/core';
import { optionsToken } from './budget';
import { Filters, Intent, normalize, policy } from './intent';
import { pageQuery, CatalogInput } from './page';
import { Settings } from './intent';
import { Options } from './provider';

// Join both channel memberships, exact translation and currency before loading Vendure prices.
// The category is a product facet. Color and size are current options of this specific variant.
export const catalogSql = `
SELECT v.id::text id,p.id::text product,t.slug,t.name,p."createdAt" created,
       category.code category,opts.codes,opts.labels,a.preview,
       CASE WHEN v."featuredAssetId" IS NULL AND lower(p."customFieldsShowncolor") <> opts.codes->>'color'
         THEN max(opts.labels->>'color') FILTER (WHERE opts.codes->>'color'=lower(p."customFieldsShowncolor"))
           OVER (PARTITION BY p.id) END shown
FROM product_variant v
JOIN product p ON p.id=v."productId" AND p.enabled AND p."deletedAt" IS NULL
JOIN product_translation t ON t."baseId"=p.id AND t."languageCode"=$2
JOIN product_channels_channel pc ON pc."productId"=p.id AND pc."channelId"=$1
JOIN product_variant_channels_channel vc ON vc."productVariantId"=v.id AND vc."channelId"=$1
JOIN product_variant_price price ON price."variantId"=v.id AND price."channelId"=$1 AND price."currencyCode"=$3
JOIN LATERAL (
 SELECT fv.code FROM product_facet_values_facet_value pf
 JOIN facet_value fv ON fv.id=pf."facetValueId"
 JOIN facet f ON f.id=fv."facetId" AND f.code='mudan-category' AND NOT f."isPrivate"
 JOIN facet_value_channels_channel fc ON fc."facetValueId"=fv.id AND fc."channelId"=$1
 JOIN facet_channels_channel cf ON cf."facetId"=f.id AND cf."channelId"=$1
 WHERE pf."productId"=p.id ORDER BY fv.id LIMIT 1
) category ON TRUE
JOIN LATERAL (
 SELECT jsonb_object_agg(regexp_replace(g.code,'^.*-',''),o.code) codes,
        jsonb_object_agg(regexp_replace(g.code,'^.*-',''),ot.name) labels
 FROM product_variant_options_product_option vo
 JOIN product_option o ON o.id=vo."productOptionId" AND o."deletedAt" IS NULL
 JOIN product_option_group g ON g.id=o."groupId" AND g."deletedAt" IS NULL
 JOIN product_option_translation ot ON ot."baseId"=o.id AND ot."languageCode"=$2
 JOIN product_option_channels_channel oc ON oc."productOptionId"=o.id AND oc."channelId"=$1
 JOIN product_option_group_channels_channel gc ON gc."productOptionGroupId"=g.id AND gc."channelId"=$1
 WHERE vo."productVariantId"=v.id
) opts ON opts.codes ?& ARRAY['color','size']
LEFT JOIN asset_channels_channel ac ON ac."assetId"=coalesce(v."featuredAssetId",p."featuredAssetId") AND ac."channelId"=$1
LEFT JOIN asset a ON a.id=ac."assetId"
WHERE v.enabled AND v."deletedAt" IS NULL
`;
type Pair = { color: string; size: string };
export type Row = {
    id: string;
    product: string;
    name: string;
    slug: string;
    category: string;
    created: Date;
    codes: Pair;
    labels: Pair;
    preview: string | null;
    shown?: string | null;
};
export type Hit = Row & { price: number; available: boolean };

export function eligible(row: Row, f: Filters) {
    return (
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug) &&
        row.slug.length <= 128 &&
        !!row.name.trim() &&
        row.name.length <= 180 &&
        [row.codes.color, row.codes.size].every((s) => /^[a-z0-9-]{1,32}$/.test(s)) &&
        (!f.category || row.category === f.category) &&
        (!f.color || row.codes.color === f.color) &&
        (!f.size || row.codes.size === f.size) &&
        (!f.term ||
            f.term
                .split(' ')
                .every((term) => normalize(row.name + ' ' + row.slug.replace(/-/g, ' ')).includes(term)))
    );
}
export function match(hit: Hit, f: Filters) {
    const { price } = hit;
    return (
        eligible(hit, f) &&
        Number.isSafeInteger(price) &&
        price >= 0 &&
        (!f.available || hit.available) &&
        (!f.min || (f.min.inclusive ? price >= f.min.value : price > f.min.value)) &&
        (!f.max || (f.max.inclusive ? price <= f.max.value : price < f.max.value))
    );
}
export function rank(rows: Hit[], intent: Intent) {
    const { filters: f, cue } = intent;
    const score = (h: Hit) =>
        Number(h.available) * 10 +
        (cue === 'match' && h.category === 'garbasaar' ? 3 : 0) +
        (f.term && normalize(h.name).startsWith(f.term) ? 2 : 0);
    return rows
        .filter((r) => match(r, f))
        .sort((a, b) => {
            const sort =
                f.sort === 'price-desc'
                    ? b.price - a.price
                    : f.sort === 'price-asc'
                      ? a.price - b.price
                      : f.sort === 'newest'
                        ? b.created.getTime() - a.created.getTime()
                        : score(b) - score(a);
            return sort || a.price - b.price || Number(a.id) - Number(b.id);
        });
}
export function card(hit: Hit, base: string) {
    const image =
        hit.preview && /^preview\/(?:[\w-]+\/)*[\w-]+\.(?:webp|png|jpe?g)$/i.test(hit.preview)
            ? base + hit.preview
            : null;
    return {
        name: hit.name,
        shown: image ? hit.shown : null,
        price: hit.price,
        color: hit.labels.color,
        size: hit.labels.size,
        image,
        href: '/product/' + hit.slug + '?' + new URLSearchParams(hit.codes),
        available: hit.available,
    };
}

export class NarrowRequest extends Error {}

@Injectable()
export class ShoppingCatalog {
    constructor(
        private db: TransactionalConnection,
        private variants: ProductVariantService,
        @Inject(optionsToken) private options: Options,
    ) {}
    async page(ctx: RequestContext, input: CatalogInput, synonyms: Settings['synonyms']) {
        const {sql, values, parts} = pageQuery(String(ctx.channelId), ctx.languageCode, ctx.currencyCode, input, synonyms);
        const rows: {id: string; variants: string[]; total: number}[] =
            await this.db.getRepository(ctx, Channel).query(sql, values);
        const count = rows[0]?.total ?? 0;
        const pages = Math.max(1, Math.ceil(count / input.take));
        return {count, pages, page: Math.min(input.page, pages), parts,
            items: rows.map(({id, variants}) => ({id, variants}))};
    }
    async find(ctx: RequestContext, intent: Intent) {
        if (ctx.currencyCode !== 'USD' || !['en', 'so'].includes(ctx.languageCode) || intent.ambiguous) return [];
        // Apply constraints before the cap. Never treat a truncated set as complete.
        const f = intent.filters;
        const scoped = 'SELECT * FROM (' + catalogSql + ') supplied WHERE ' +
            "($4::text IS NULL OR category=$4) AND ($5::text IS NULL OR codes->>'color'=$5) " +
            "AND ($6::text IS NULL OR codes->>'size'=$6) AND NOT EXISTS " +
            "(SELECT FROM unnest($7::text[]) word WHERE strpos(lower(name||' '||replace(slug,'-',' ')),word)=0) " +
            'ORDER BY id::int LIMIT 257';
        const rows: Row[] = await this.db.getRepository(ctx, Channel).query(scoped,
            [ctx.channelId, ctx.languageCode, ctx.currencyCode, f.category, f.color, f.size, f.term?.split(' ') ?? []]);
        if (rows.length > 256) throw new NarrowRequest();
        const list = rows.filter((r) => eligible(r, intent.filters));
        const hits: Hit[] = [];
        for (let i = 0; i < list.length; i += 32) {
            const chunk = list.slice(i, i + 32);
            const variants = await this.variants.findByIds(
                ctx,
                chunk.map((x) => x.id),
            );
            await Promise.all(
                variants.map(async (v) => {
                    const row = chunk.find((x) => x.id === String(v.id));
                    if (!row || !v.enabled || v.deletedAt || v.currencyCode !== ctx.currencyCode) return;
                    const level = await this.variants.getDisplayStockLevel(ctx, v);
                    hits.push({
                        ...row,
                        price: v.priceWithTax,
                        available: level === 'IN_STOCK' || level === 'LOW_STOCK',
                    });
                }),
            );
        }
        return rank(hits, intent);
    }
    reply(ctx: RequestContext, intent: Intent, hits: Hit[]) {
        const so = ctx.languageCode === 'so';
        const available = hits.filter((h) => h.available);
        const compare = intent.cue === 'compare';
        const distinct = new Map<string, Hit>();
        for (const row of available) if (!distinct.has(row.product)) distinct.set(row.product, row);
        const chosen = [...distinct.values()].slice(0, compare ? 2 : 3);
        let answer =
            chosen.length === 1
                ? so
                    ? 'Kan hadda waa la heli karaa.'
                    : 'This style is in stock.'
                : so
                  ? 'Kuwani hadda waa la heli karaa.'
                  : 'These options are currently in stock.';
        if (!chosen.length)
            answer = hits.length
                ? so
                    ? 'Waa la waayay hadda. Isku day cabbir ama midab kale.'
                    : 'Those variants are out of stock. Try a different size or color.'
                : so
                  ? 'Wax u dhigma ma helin. Beddel hal shuruud ama dib u bilow.'
                  : 'No exact match. Change one filter or reset to try again.';
        else if (intent.detail) {
            const labels = Array.from(new Set(available.map((h) => h.labels[intent.detail!]))).slice(0, 14);
            answer = (so ? 'Hadda waa la heli karaa — ' : 'Available now — ') + labels.join(', ') + '.';
        } else if (compare) {
            const diff = chosen.length === 2 ? Math.abs(chosen[0].price - chosen[1].price) / 100 : undefined;
            answer =
                diff === undefined
                    ? so
                        ? 'Hal nooc oo keliya ayaa jira.'
                        : 'Only one matching style is in stock.'
                    : (so ? 'Farqiga qiimuhu waa $' : 'The price difference is $') + diff.toFixed(2) + '.';
        } else if (intent.cue === 'match' && intent.filters.color) {
            answer = so
                ? 'Midabku wuxuu la mid yahay kii aad dooratay.'
                : 'These pieces match your selected color.';
        }
        return { answer, cards: chosen.map((h) => card(h, this.options.assetPrefix)), empty: !available.length };
    }
    async policyAnswer(ctx: RequestContext, question: string) {
        const so = ctx.languageCode === 'so',
            topic = policy(question);
        const unknown = so ? 'Faahfaahintaas lama hayo.' : 'That detail is unavailable.';
        if (topic === 'returns')
            return so
                ? 'Tijaabadan, alaabta waxaa lagu celin karaa toddoba maalmood gudahood.'
                : 'Demo returns are accepted within seven days.';
        if (topic === 'other') return unknown;
        const repo = this.db.getRepository(ctx, Channel);
        if (topic === 'payment') {
            const rows: { code: string }[] = await repo.query(
                `SELECT m.code FROM payment_method m
             JOIN payment_method_channels_channel c ON c."paymentMethodId"=m.id
             WHERE c."channelId"=$1 AND m.enabled AND m.code IN ('mudan-cash','mudan-mobile')`,
                [ctx.channelId],
            );
            const methods = rows.map((r) =>
                r.code === 'mudan-cash'
                    ? so
                        ? 'lacag caddaan ah markaad hesho'
                        : 'cash at handoff'
                    : so
                      ? 'lacag moobil'
                      : 'mobile money',
            );
            return methods.length
                ? (so ? 'Lacag-bixin tijaabo ah oo keliya — ' : 'Simulated payments only — ') +
                      methods.join(', ') +
                      '.'
                : unknown;
        }
        const [rule] = await repo.query(
            `SELECT calculator FROM shipping_method m JOIN shipping_method_channels_channel c
            ON c."shippingMethodId"=m.id WHERE c."channelId"=$1 AND m."deletedAt" IS NULL AND m.code=$2`,
            [ctx.channelId, topic === 'pickup' ? 'mudan-pickup' : 'mudan-delivery'],
        );
        if (!rule) return unknown;
        const calc = typeof rule.calculator === 'string' ? JSON.parse(rule.calculator) : rule.calculator;
        const rate = Number(calc.args?.find((a: { name: string }) => a.name === 'rate')?.value);
        const threshold = Number(calc.args?.find((a: { name: string }) => a.name === 'threshold')?.value);
        if (topic === 'pickup')
            return rate === 0 || threshold === 0
                ? so
                    ? 'Haa, si bilaash ah ayaad uga soo qaadan kartaa Hodan. Waa tijaabo.'
                    : 'Yes. Demo pickup in Hodan is free.'
                : unknown;
        const fees =
            calc.code === 'mudan-rate' &&
            Number.isSafeInteger(rate) &&
            Number.isSafeInteger(threshold) &&
            ctx.currencyCode === 'USD'
                ? ' $' +
                  (rate / 100).toFixed(2) +
                  (so ? ', bilaash marka wadartu gaarto $' : ', free from $') +
                  (threshold / 100).toFixed(2) +
                  '.'
                : '';
        return (
            (so
                ? 'Gaarsiinta tijaabada ah ee Muqdisho waxay qaadan kartaa 1–2 maalmood.'
                : 'Demo delivery in Mogadishu typically takes 1–2 days.') + fees
        );
    }
}
