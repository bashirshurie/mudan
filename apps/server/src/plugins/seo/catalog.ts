import { z } from 'zod';
import { active, destinations, images } from '../campaigns/campaign';
import { homepage } from '../homepage/homepage.plugin';
import type { Defaults, Image, Kind, Language, Override } from './types';

// Use exact translations here. Vendure's normal fallback is useful for shopping,
// but cannot prove that a URL is an equivalent in the other language.
export const catalogSql = `
WITH locales(lang) AS (VALUES ('en'), ('so'))
SELECT 'product' kind, p.id::text, l.lang locale, t.slug, t.name, t.description,
    coalesce(t."customFieldsLocalalt", CASE WHEN l.lang='en' THEN p."customFieldsImagealt" END) alt,
    p."featuredAssetId"::text image, greatest(p."updatedAt",t."updatedAt",v.modified) modified,
    NULL::text target, true available
FROM product p JOIN product_channels_channel pc ON pc."productId"=p.id AND pc."channelId"=$1
JOIN LATERAL (
    SELECT max(v."updatedAt") modified FROM product_variant v
    JOIN product_variant_channels_channel vc ON vc."productVariantId"=v.id AND vc."channelId"=$1
    WHERE v."productId"=p.id AND v.enabled AND v."deletedAt" IS NULL
) v ON v.modified IS NOT NULL
CROSS JOIN locales l LEFT JOIN product_translation t ON t."baseId"=p.id AND t."languageCode"=l.lang
WHERE p.enabled AND p."deletedAt" IS NULL
UNION ALL
SELECT 'collection', c.id::text,l.lang,t.slug,t.name,t.description,t.name,c."featuredAssetId"::text,
    greatest(c."updatedAt",t."updatedAt"),NULL,true
FROM collection c JOIN collection_channels_channel cc ON cc."collectionId"=c.id AND cc."channelId"=$1
CROSS JOIN locales l LEFT JOIN collection_translation t ON t."baseId"=c.id AND t."languageCode"=l.lang
WHERE NOT c."isRoot" AND NOT c."isPrivate"
UNION ALL
SELECT 'campaigns',c.id::text,l.lang,c.slug,copy->>'title',copy->>'message',copy->>'title',
    c."assetId"::text,NULL,c.destination,d.target IS NOT NULL
FROM mudan_campaign c CROSS JOIN locales l
CROSS JOIN LATERAL (SELECT CASE WHEN l.lang='en' THEN c.en ELSE c.so END AS copy) localized
LEFT JOIN (${destinations}) d ON d.target=c.destination
WHERE c."channelId"=$1 AND ${active}
ORDER BY kind, id, locale`;

export const assetsSql = `SELECT i.id::text, i.preview, coalesce(t.name,i.preview) AS name FROM (${images}) i
    LEFT JOIN asset_translation t ON t."baseId"=i.id AND t."languageCode"='en' ORDER BY name`;

const line = (max: number) =>
    z
        .string()
        .trim()
        .max(max)
        .regex(/^[^<>\u0000-\u001f]*$/);
const imageId = z.string().regex(/^(?:[1-9]\d{0,9})?$/);
const defaults = z.strictObject({
    brand: line(45).min(1),
    template: line(80).refine(
        (s) =>
            s.split('{title}').length === 2 &&
            s.split('{brand}').length === 2 &&
            !/[{}]/.test(s.replace(/\{(title|brand)\}/g, '')),
    ),
    en: line(320).min(1),
    so: line(320).min(1),
    imageId,
});
const override = z.strictObject({ title: line(120), description: line(320), imageId });
const identity = { channel: z.string(), revision: z.number().int().nonnegative() };
export const change = z.union([
    z.strictObject({ ...identity, key: z.literal('site'), value: defaults }),
    z.strictObject({
        ...identity,
        key: z.string().regex(/^(home|product|collection|campaigns):\d+:(en|so)$/),
        value: override,
    }),
]);
export type Settings = {
    revision: number;
    defaults: Defaults;
    overrides: Record<string, Override>;
};
export const initial: Settings = {
    revision: 0,
    overrides: {},
    defaults: {
        brand: 'MUDAN',
        template: '{title} | {brand}',
        imageId: '',
        en: 'Explore abayas, jackets and garbasaar. Compare colours and sizes in our demonstration store.',
        so: 'Ka dhex dooro cabaayado, jaakado iyo garbasaar. Isbarbar dhig midabbada iyo cabbirrada dukaankeenna tijaabada ah.',
    },
};

export type Source = {
    id: string;
    kind: Kind;
    locale: Language;
    name?: string;
    slug?: string;
    description?: string;
    alt?: string;
    image?: string;
    modified?: Date;
    target?: string;
    available: boolean;
};

export function homeSources(value: unknown, assets: Image[], modified?: Date): Source[] {
    const parsed = homepage.safeParse(value);
    if (!parsed.success || !parsed.data.published) return [];
    const page = parsed.data;
    const banner = page.bannerVisible && [page.desktopId, page.mobileId].every((id) => assets.some((a) => a.id === id));
    return (['en', 'so'] as const).map((locale) => {
        const copy = locale === 'en' ? page : page.so;
        return {
            kind: 'home',
            id: '0',
            locale,
            modified,
            name: banner ? copy?.title : copy?.featuredHeading,
            description: banner
                ? [copy?.tagline, copy?.lookDescription].filter(Boolean).join(' ')
                : copy?.lookDescription,
            image: banner ? page.desktopId : undefined,
            alt: copy?.alt,
            target: banner ? page.target : undefined,
            available: !!copy?.featuredHeading && (!banner || !!(copy.title && copy.tagline && copy.actionLabel)),
        };
    });
}

function plain(text?: string) {
    return (text || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

function automaticDescription(source: Source, site: Defaults) {
    const { locale, name, slug } = source;
    let text = plain(source.description);
    // Match the store's neutral copy when the original Hodan description is still in use.
    if (
        slug === 'hodan-crepe-abaya' &&
        text === 'A flowing crepe abaya with a relaxed silhouette and a rich merlot finish.'
    ) {
        text =
            locale === 'so'
                ? 'Cabaayad kareeb ah oo si dabacsan u dhacaysa.'
                : 'A flowing crepe abaya with a relaxed silhouette.';
    }
    if (!text) return name ? name + ' · ' + site[locale] : site[locale];
    return text.length > 160 ? text.slice(0, 157).replace(/\s+\S*$/, '') + '…' : text;
}

// These same rows drive the editor, local audit, Shop metadata, indexing decision and sitemap.
export function buildPages(sources: Source[], assets: Image[], settings: Settings) {
    const site = settings.defaults;
    const byId = new Map(assets.map((a) => [a.id, a.url]));
    const siteImage =
        byId.get(site.imageId) || byId.get(sources.find((s) => s.kind === 'home' && s.available)?.image || '');
    const rows = sources.map((source) => {
        const { kind, id, locale, slug, modified, target } = source;
        const key = [kind, id, locale].join(':');
        const name = plain(source.name);
        const override = settings.overrides[key] || { title: '', description: '', imageId: '' };
        const automatic = automaticDescription(source, site);
        const title = site.template.replace(/\{(title|brand)\}/g, (_, key) =>
            key === 'title' ? override.title || name : site.brand,
        );
        const description = override.description || automatic;
        const ownImage = byId.get(source.image || '');
        const fallbackImage = ownImage || siteImage || '';
        const image = byId.get(override.imageId) || fallbackImage;
        const home = sources.find((s) => s.kind === 'home' && s.locale === locale && s.available);
        const alt =
            plain(image === ownImage ? source.alt : home && image === byId.get(home.image || '') ? home.alt : '') ||
            name;
        const issues: string[] = [];
        const validSlug = kind === 'home' || (!!slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug));
        const path = kind === 'home' ? '/' + locale : validSlug ? `/${locale}/${kind}/${slug}` : '';
        if (!name) issues.push('Add a translated name or heading.');
        if (!validSlug) issues.push('Check the translated slug.');
        if (!source.available)
            issues.push(kind === 'home' ? 'Complete the homepage translation.' : 'Check the campaign destination.');
        if (!plain(source.description) && !override.description)
            issues.push('Add a localized description. Using the site default.');
        if (!ownImage && !override.imageId) issues.push('Choose a page image.');
        if (!ownImage && !override.imageId && site.imageId && !byId.has(site.imageId))
            issues.push('Replace the missing site image.');
        if (override.imageId && !byId.has(override.imageId)) issues.push('Replace the missing social image.');
        if (ownImage && !plain(source.alt)) issues.push('Add translated image alt text.');
        return {
            kind,
            id,
            key,
            locale,
            path,
            name,
            title,
            description,
            automatic,
            override,
            image,
            fallbackImage,
            alt,
            issues,
            target,
            eligible: !!(source.available && name && path),
            modified: modified?.toISOString(),
            brand: site.brand,
        };
    });
    const paths = new Map<string, number>();
    for (const row of rows) if (row.path) paths.set(row.path, (paths.get(row.path) || 0) + 1);
    const valid = new Set(rows.filter((row) => row.eligible && paths.get(row.path) === 1).map((row) => row.path));
    // Check campaigns first, independent of input order. The homepage can link to them.
    for (const row of [...rows.filter((r) => r.kind !== 'home'), ...rows.filter((r) => r.kind === 'home')]) {
        if (row.path && paths.get(row.path)! > 1) row.issues.push('Resolve the duplicate canonical path.');
        if (row.target && row.target !== '/search' && !valid.has('/' + row.locale + row.target)) {
            row.issues.push('Repair the internal destination.');
            // The published homepage falls back to /search when a campaign expires.
            if (row.kind !== 'home' || !row.target.startsWith('/campaigns/')) valid.delete(row.path);
        }
        row.eligible = valid.has(row.path);
    }
    const names = new Map<string, number>();
    const nameKey = (row: (typeof rows)[number]) => row.locale + ':' + row.title.toLowerCase().trim();
    const links = new Map<string, string>();
    for (const row of rows)
        if (row.eligible) {
            names.set(nameKey(row), (names.get(nameKey(row)) || 0) + 1);
            links.set(row.key, row.path);
        }
    return rows.map((row) => {
        if (row.eligible && names.get(nameKey(row))! > 1) row.issues.push('Duplicate title in this language.');
        const link = (lang: Language) => links.get([row.kind, row.id, lang].join(':'));
        const en = link('en'),
            so = link('so');
        if (!en || !so) row.issues.push('Check the missing language alternate.');
        return { ...row, en, so };
    });
}
