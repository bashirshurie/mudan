import {Retry} from '@/components/ui/mudan';
import { query } from '@/platform/vendure/api';
import {GetProductDetailQuery} from '@/features/products/graphql';
import {ProductInfo} from '../components/product-info';
import {notFound } from 'next/navigation';
import {metadataFor} from '@/platform/seo/pages';
import {StructuredData} from '@/platform/seo/structured-data';
import {productSchema} from '../schema';
import {getTranslations} from 'next-intl/server';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {getRouteLocale} from '@/platform/i18n/server';

async function getProductData(slug: string, currencyCode: string) {
    const locale = await getRouteLocale();
    const result = await query(GetProductDetailQuery, {slug}, {
        languageCode: locale, currencyCode, fetch: {cache: 'no-store'},
    });
    const product = result.data.product;
    // Normalize just the original Phase 01 sentence, including for metadata.
    // Later manager edits and variant photographs remain independent.
    if (product?.slug === 'hodan-crepe-abaya' &&
        product.description.replace(/<[^>]*>/g, ' ').trim() ===
        'A flowing crepe abaya with a relaxed silhouette and a rich merlot finish.') {
        const t = await getTranslations({locale, namespace: 'Detail'});
        return {...result, data: {product: {...product, description: t('neutral')}}};
    }
    return result;
}

export async function generateMetadata({params}: PageProps<'/[locale]/product/[slug]'>) {
    return metadataFor('/product/' + (await params).slug);
}

export async function ProductDetail({params, modal = false}: {
    params: Promise<{slug: string}>;
    modal?: boolean;
}) {
    const {slug} = await params;
    const currency = await getActiveCurrencyCode();
    const result = await getProductData(slug, currency).catch(() => null);
    if (!result) return <Retry/>;
    const {data: {product}} = result;
    if (!product) notFound();
    return <>
        {!modal && <StructuredData route={'/product/' + slug} product={productSchema(product, await getRouteLocale())}/>}
        <ProductInfo key={slug} product={product} currency={currency} modal={modal}/>
    </>;
}

export default function ProductPage({params}: PageProps<'/[locale]/product/[slug]'>) {
    return <ProductDetail params={params}/>;
}

export function ProductModal({params}: PageProps<'/[locale]/product/[slug]'>) {
    return <ProductDetail params={params} modal/>;
}

export function NoProductModal() {
    return null;
}
