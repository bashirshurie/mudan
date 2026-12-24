import {Retry} from '@/components/ui/mudan';
import {notFound} from 'next/navigation';
import {query} from '@/platform/vendure/api';
import {Catalog} from '@/features/search/catalog';
import {cache} from 'react';
import {CollectionQuery} from '../graphql';
import {getRouteLocale} from '@/platform/i18n/server';
import {metadataFor} from '@/platform/seo/pages';
import {StructuredData} from '@/platform/seo/structured-data';

const getCollectionMetadata = cache(async (slug: string) =>
    query(CollectionQuery, {slug}, {languageCode: await getRouteLocale(), fetch: {cache: 'no-store'}})
);

export async function generateMetadata({params}: PageProps<'/[locale]/collection/[slug]'>) {
    return metadataFor('/collection/' + (await params).slug);
}

export default async function CollectionPage({params, searchParams}: PageProps<'/[locale]/collection/[slug]'>) {
    const {slug} = await params;
    const result = await getCollectionMetadata(slug).catch(() => null);
    if (!result) return <Retry/>;
    const {data: {collection}} = result;
    if (!collection) notFound();
    return <>
        <StructuredData route={'/collection/' + slug}/>
        <Catalog heading={collection.name} params={await searchParams} collection={collection}/>
    </>;
}
