import type {Metadata} from 'next';
import {getTranslations} from 'next-intl/server';
import {getRouteLocale} from '@/platform/i18n/server';
import {Catalog} from "../catalog";
import {SITE_NAME, noIndexRobots} from '@/config/metadata';

export async function generateMetadata(): Promise<Metadata> {
    const locale = await getRouteLocale();
    const t = await getTranslations({locale, namespace: 'Search'});
    return {
        title: t('pageTitle'),
        description: t('metaCatalogDescription', {siteName: SITE_NAME}),
        robots: noIndexRobots(),
    };
}


export default async function SearchPage({searchParams}: PageProps<'/[locale]/search'>) {
    const params = await searchParams;
    const term = typeof params.q === 'string' ? params.q.trim() : '';
    const t = await getTranslations();
    return <Catalog params={params} heading={term ? t('Search.resultsTitle', {query: term}) : t('ShopNav.all')}/>;
}
