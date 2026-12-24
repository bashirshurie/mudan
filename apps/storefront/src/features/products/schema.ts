import {buildCanonicalUrl} from '@/config/metadata';
import {groupKey, inStock} from './options';
import type {ProductDetail} from './product-options';

export function productSchema(product: ProductDetail, locale: string) {
    const url = buildCanonicalUrl('/' + locale + '/product/' + product.slug);
    const image = product.featuredAsset?.preview ?? product.assets[0]?.preview;
    const offers = product.variants.map(variant => {
        const link = new URL(url);
        for (const option of variant.options) link.searchParams.set(groupKey(option.group.code), option.code);
        return {
            '@type': 'Offer',
            url: link.href,
            sku: variant.sku,
            price: (variant.priceWithTax / 100).toFixed(2),
            priceCurrency: variant.currencyCode,
            availability: 'https://schema.org/' + (inStock(variant) ? 'InStock' : 'OutOfStock'),
        };
    });
    return {
        image,
        description: product.description.replace(/<[^>]*>/g, ' ').trim() || undefined,
        offers: offers.length ? offers : undefined,
    };
}
