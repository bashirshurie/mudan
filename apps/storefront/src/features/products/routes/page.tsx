import {Retry} from '@/components/ui/mudan';
import type { Metadata } from 'next';
import { query } from '@/platform/vendure/api';
import {GetProductDetailQuery} from '@/features/products/graphql';
import {ProductInfo} from '../components/product-info';
import {notFound } from 'next/navigation';
import { cache } from 'react';
import { routing } from '@/platform/i18n/routing';
import {
    SITE_NAME,
    truncateDescription,
    buildCanonicalUrl,
    buildOgImages,
} from '@/config/metadata';
import {getTranslations} from 'next-intl/server';
import {toOgLocale} from '@/platform/i18n/locale-utils';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {getRouteLocale} from '@/platform/i18n/server';

// Share the read with metadata for this request. A refresh must see Dashboard edits.
const getProductData = cache(async (slug: string, currencyCode: string) => {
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
});

export async function generateMetadata({
    params,
}: PageProps<'/[locale]/product/[slug]'>): Promise<Metadata> {
    const { slug } = await params;
    const locale = await getRouteLocale();
    const currencyCode = await getActiveCurrencyCode();
    const result = await getProductData(slug, currencyCode).catch(() => null);
    if (!result) return {title: SITE_NAME};
    const product = result.data.product;

    const t = await getTranslations({locale, namespace: 'Product'});

    if (!product) {
        return {
            title: t('notFound'),
        };
    }

    const description = truncateDescription(product.description);
    const fallbackDescription = t('shopProductAt', {name: product.name, siteName: SITE_NAME});
    const ogImage = product.featuredAsset?.preview ?? product.assets[0]?.preview;
    const ogLocale = toOgLocale(locale);
    const productPath = `/product/${product.slug}`;

    return {
        title: product.name,
        description: description || fallbackDescription,
        alternates: {
            canonical: buildCanonicalUrl(`/${locale}${productPath}`),
            languages: Object.fromEntries(
                routing.locales.map((l) => [l, buildCanonicalUrl(`/${l}${productPath}`)])
            ),
        },
        openGraph: {
            title: product.name,
            description: description || fallbackDescription,
            type: 'website',
            locale: ogLocale,
            url: buildCanonicalUrl(`/${locale}${productPath}`),
            images: buildOgImages(ogImage, product.name),
        },
        twitter: {
            card: 'summary_large_image',
            title: product.name,
            description: description || fallbackDescription,
            images: ogImage ? [ogImage] : undefined,
        },
    };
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
    return <ProductInfo key={slug} product={product} currency={currency} modal={modal}/>;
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
