import {Retry} from '@/components/ui/mudan';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {query} from '@/platform/vendure/api';
import {Catalog} from '@/features/search/catalog';
import {cache} from 'react';
import {CollectionQuery} from '../graphql';
import { routing } from '@/platform/i18n/routing';
import {
    SITE_NAME,
    truncateDescription,
    buildCanonicalUrl,
    buildOgImages,
} from '@/config/metadata';
import {toOgLocale} from '@/platform/i18n/locale-utils';
import {getRouteLocale} from '@/platform/i18n/server';
import {getTranslations} from 'next-intl/server';


const getCollectionMetadata = cache(async (slug: string) =>
    query(CollectionQuery, {slug}, {languageCode: await getRouteLocale(), fetch: {cache: 'no-store'}})
);

export async function generateMetadata({
    params,
}: PageProps<'/[locale]/collection/[slug]'>): Promise<Metadata> {
    const { slug } = await params;
    const locale = await getRouteLocale();
    const result = await getCollectionMetadata(slug).catch(() => null);
    if (!result) return {title: SITE_NAME};
    const collection = result.data.collection;

    const t = await getTranslations({locale, namespace: 'Collection'});

    if (!collection) {
        return {
            title: t('collectionNotFound'),
        };
    }

    const description =
        truncateDescription(collection.description) ||
        t('browseCollectionAt', {name: collection.name, siteName: SITE_NAME});
    const ogLocale = toOgLocale(locale);
    const collectionPath = `/collection/${collection.slug}`;

    return {
        title: collection.name,
        description,
        alternates: {
            canonical: buildCanonicalUrl(`/${locale}${collectionPath}`),
            languages: Object.fromEntries(
                routing.locales.map((l) => [l, buildCanonicalUrl(`/${l}${collectionPath}`)])
            ),
        },
        openGraph: {
            title: collection.name,
            description,
            type: 'website',
            locale: ogLocale,
            url: buildCanonicalUrl(`/${locale}${collectionPath}`),
            images: buildOgImages(collection.featuredAsset?.preview, collection.name),
        },
        twitter: {
            card: 'summary_large_image',
            title: collection.name,
            description,
            images: collection.featuredAsset?.preview
                ? [collection.featuredAsset.preview]
                : undefined,
        },
    };
}


export default async function CollectionPage({params, searchParams}: PageProps<'/[locale]/collection/[slug]'>) {
    const {slug} = await params;
    const result = await getCollectionMetadata(slug).catch(() => null);
    if (!result) return <Retry/>;
    const {data: {collection}} = result;
    if (!collection) notFound();
    return <Catalog heading={collection.name} params={await searchParams} collection={collection}/>;
}
