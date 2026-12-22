import type {Metadata} from 'next';
import {getTranslations} from 'next-intl/server';
import {getRouteLocale} from '@/platform/i18n/server';
import {Catalog} from "../catalog";
import {SITE_NAME, noIndexRobots} from '@/config/metadata';

export async function generateMetadata({
    searchParams,
}: PageProps<'/[locale]/search'>): Promise<Metadata> {
    const resolvedParams = await searchParams;
    const locale = await getRouteLocale();
    const t = await getTranslations({locale, namespace: 'Search'});
    const searchQuery = typeof resolvedParams.q === 'string' ? resolvedParams.q : '';

    const title = searchQuery
        ? t('resultsTitle', {query: searchQuery})
        : t('pageTitle');

    return {
        title,
        description: searchQuery
            ? t('metaDescription', {query: searchQuery, siteName: SITE_NAME})
            : t('metaCatalogDescription', {siteName: SITE_NAME}),
        robots: noIndexRobots(),
    };
}


export default async function SearchPage({searchParams}: PageProps<'/[locale]/search'>) {
    const params = await searchParams;
    const term = typeof params.q === 'string' ? params.q.trim() : '';
    const t = await getTranslations();
    return <Catalog params={params} heading={term ? t('Search.resultsTitle', {query: term}) : t('ShopNav.all')}/>;
}
