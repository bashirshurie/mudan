import {useTranslations} from 'next-intl';
import {Photo} from '@/components/ui/mudan';
import {PriceRange} from '../price-range';
import {ProductLink} from '../product-link';
import {Wish} from '../wishlist';
import {groupKey, inStock, optionOrder} from '../options';
import type {CardData} from '../card-data';

export function ProductCard({product}: {product: CardData}) {
    const t = useTranslations('Availability');
    const {name, slug, variants, optionGroups, featuredAsset, customFields} = product;
    const available = variants.some(inStock);
    const used = new Set(variants.flatMap(v => v.options.map(o => o.id)));
    const colors = optionGroups.find(g => groupKey(g.code) === 'color')?.options.filter(o => used.has(o.id)).sort(optionOrder);
    const option = colors?.length === 1 ? '?color=' + encodeURIComponent(colors[0].code) : '';
    return <article className="card">
        <ProductLink href={'/product/' + slug + option}>
            <span className="frame">
                <Photo src={variants.find(v => v.featuredAsset)?.featuredAsset?.preview ?? featuredAsset?.preview}
                    alt={customFields?.localAlt || customFields?.imageAlt || name}/>
            </span>
            <span className="card-title">{name}</span>
            <span className="price"><PriceRange variants={variants}/></span>
            <span className={available ? 'sr-only' : 'subtle'}>{available ? t('stock') : t('out')}</span>
            <span className="swatches">{colors?.map(o =>
                <span key={o.id} className="dot" role="img" aria-label={o.name} title={o.name}
                    style={{backgroundColor: o.customFields?.swatch ?? undefined}}/>
            )}</span>
        </ProductLink>
        <Wish product={product}/>
    </article>;
}
