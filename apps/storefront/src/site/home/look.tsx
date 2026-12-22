'use client';

import {useState} from 'react';
import {Icon, Panel, Photo} from '@/components/ui/mudan';
import {Link} from '@/platform/i18n/navigation';
import {PriceRange} from '@/features/products/price-range';
import type {CardData} from '@/features/products/card-data';

export function Look({title, subtitle, description, image, items}: {
    title: string; subtitle?: string; description: string; image?: string;
    items: {product: CardData; color: string; code: string}[];
}) {
    const [open, setOpen] = useState(false);
    return <>
        <button className="look" onClick={() => setOpen(true)}><span><Icon name="plus"/></span>{title}</button>
        {open && <Panel title={title} close={() => setOpen(false)}>
            <div className="padded">
                {image && <Photo className="outfit" src={image} alt=""/>}
                {subtitle && <h3>{subtitle}</h3>}
                <p>{description}</p>
                {items.map(({product, color, code}) => <Link key={product.id}
                    href={'/product/' + product.slug + '?color=' + encodeURIComponent(code)}
                    prefetch={false} scroll={false} className="mini" onClick={() => setOpen(false)}>
                    <Photo src={product.variants.find(v => v.featuredAsset)?.featuredAsset?.preview ?? product.featuredAsset?.preview}
                        alt={product.customFields?.imageAlt || product.name}/>
                    <span>{product.name}<small>{color} · <PriceRange variants={product.variants}/></small></span>
                </Link>)}
            </div>
        </Panel>}
    </>;
}
