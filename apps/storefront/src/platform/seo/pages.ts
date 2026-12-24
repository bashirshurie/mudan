import {cache} from 'react';
import type {Metadata} from 'next';
import {buildCanonicalUrl, buildOgImages, noIndexRobots} from '@/config/metadata';
import {toOgLocale} from '@/platform/i18n/locale-utils';
import {getRouteLocale} from '@/platform/i18n/server';
import {query} from '@/platform/vendure/api';
import {graphql, type ResultOf} from '@/platform/vendure/graphql';

const seoQuery = graphql(`
    query StorefrontSeo($path: String) {
        mudanSeo(path: $path) {
            path en so name title description brand image alt modified
        }
    }
`);

type Page = ResultOf<typeof seoQuery>['mudanSeo'][number];

// Never send a shopper token or copy request headers, parameters or fragments into these URLs.
export async function readPages(path?: string) {
    const {data} = await query(seoQuery, {path}, {fetch: {cache: 'no-store'}});
    return data.mudanSeo;
}

// Share a single fresh snapshot between the head and JSON-LD within each render.
export const pageFor = cache(async (route: string) => {
    const path = '/' + await getRouteLocale() + route;
    const pages = await readPages(path).catch(() => []);
    return pages.find(page => page.path === path);
});

export function languages(page: Page) {
    if (!page.en || !page.so) return undefined;
    const en = buildCanonicalUrl(page.en);
    return {en, so: buildCanonicalUrl(page.so), 'x-default': en};
}

export async function metadataFor(route: string): Promise<Metadata> {
    const page = await pageFor(route);
    if (!page) return {robots: noIndexRobots()};
    const {title, description, image, alt, brand, path} = page;
    const canonical = buildCanonicalUrl(path);
    const locale = await getRouteLocale();
    const images = buildOgImages(image, alt);
    const alternates = languages(page);
    return {
        title: {absolute: title},
        description,
        robots: noIndexRobots(),
        alternates: {canonical, languages: alternates},
        openGraph: {
            type: 'website', siteName: brand, title, description, images, url: canonical,
            locale: toOgLocale(locale),
            alternateLocale: alternates ? toOgLocale(locale === 'en' ? 'so' : 'en') : undefined,
        },
        twitter: {card: image ? 'summary_large_image' : 'summary', title, description, images},
    };
}
