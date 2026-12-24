import {useTranslations} from 'next-intl';
import {Photo} from '@/components/ui/mudan';
import {PriceRange} from '../price-range';
import {ProductLink} from '../product-link';
import {Wish} from '../wishlist';
import {groupKey, inStock, optionOrder} from '../options';
import type {CardData} from '../card-data';

export function ProductCard({product}: {product: CardData}) {
    const t = useTranslations('Availability');
    const detail = useTranslations('Detail');
    const {name, slug, variants, optionGroups, featuredAsset, customFields} = product;
    const available = variants.some(inStock);
    const used = new Set(variants.flatMap(v => v.options.map(o => o.id)));
    const colors = optionGroups.find(g => groupKey(g.code) === 'color')?.options.filter(o => used.has(o.id)).sort(optionOrder);
    const sizes = optionGroups.find(g => groupKey(g.code) === 'size')?.options.filter(o => used.has(o.id));
    const selection = new URLSearchParams();
    const photo = variants.find(v => v.featuredAsset)?.featuredAsset;
    const shown = !photo && colors?.length === 1 && customFields?.shownColor &&
        colors[0].code !== customFields.shownColor.toLowerCase()
        ? optionGroups.flatMap(g => g.options).find(o => o.code === customFields.shownColor?.toLowerCase())?.name : null;
    if (colors?.length === 1) selection.set('color', colors[0].code);
    if (sizes?.length === 1 && sizes[0].code !== 'one-size') selection.set('size', sizes[0].code);
    const option = selection.size ? '?' + selection : '';
    return <article className="card">
        <ProductLink href={'/product/' + slug + option}>
            <span className="frame">
                <Photo src={photo?.preview ?? featuredAsset?.preview}
                    alt={customFields?.localAlt || customFields?.imageAlt || name}/>
            </span>
            <span className="card-title">{name}</span>
            <span className="price"><PriceRange variants={variants}/></span>
            {shown && <span className="subtle">{detail('shown', {color: shown})}</span>}
            <span className={available ? 'sr-only' : 'subtle'}>{available ? t('stock') : t('out')}</span>
            <span className="swatches">{colors?.map(o =>
                <span key={o.id} className="dot" role="img" aria-label={o.name} title={o.name}
                    style={{backgroundColor: o.customFields?.swatch ?? undefined}}/>
            )}</span>
        </ProductLink>
        <Wish product={product}/>
    </article>;
}
