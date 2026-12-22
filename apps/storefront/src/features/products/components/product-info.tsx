'use client';
import {useTranslations} from 'next-intl';

import {useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {Panel, Photo, Quantity} from '@/components/ui/mudan';
import {Link} from '@/platform/i18n/navigation';
import {useBag} from '@/features/cart/bag';
import {Price} from '@/features/pricing/price';
import {getDisplayOptionGroups, type ProductDetail} from '../product-options';
import {groupKey, inStock, sizeOrder, selectOptions} from '../options';
import {Wish} from '../wishlist';
import {PriceRange} from '../price-range';

export function ProductInfo({product, currency, modal}: {product: ProductDetail; currency: string; modal: boolean}) {
    const t = useTranslations('Detail');
    const params = useSearchParams();
    const [quantity, setQuantity] = useState(1);
    const [guide, setGuide] = useState(false);
    const policy = useTranslations('Demo');
    const bag = useBag();
    const groups = getDisplayOptionGroups(product);
    const {selected, valid, variant} = selectOptions(groups, product.variants, params);
    const available = variant && inStock(variant);
    const color = selected.get('color');
    const category = product.collections.find(c => c.parent?.id);
    const fields = product.customFields;
    const photo = variant?.featuredAsset ?? product.featuredAsset ?? product.assets[0];
    const shown = !variant?.featuredAsset && fields?.shownColor
        ? groups.flatMap(g => g.options).find(o => o.code === fields.shownColor?.toLowerCase())?.name ?? fields.shownColor : null;
    const description = product.description.replace(/<[^>]*>/g, ' ').trim();
    const priced = product.variants.filter(v => !color || v.options.some(o => o.id === color.id));

    function choose(code: string, value: string) {
        const query = new URLSearchParams(params);
        for (const group of groups) {
            const key = groupKey(group.code);
            const option = selected.get(key);
            if (group.code !== key) query.delete(group.code);
            if (option) query.set(key, option.code);
        }
        query.set(code, value);
        if (query.toString() !== params.toString()) {
            const depth = modal ? (history.state?.mudanDepth ?? 0) + 1 : 0;
            history.pushState({mudanDepth: depth}, '', '?' + query);
        }
        setQuantity(1);
    }

    const Title = modal ? 'h2' : 'h1';
    const content = <div className="detail-grid">
        <div className="photo">
            <Photo src={photo?.preview} alt={variant?.featuredAsset ? variant.name : fields?.localAlt || fields?.imageAlt || product.name}/>
            <Wish product={product} variantId={variant?.id} detail/>
            {shown && <p className="caption" id="shown">{t('shown',{color:shown})}</p>}
        </div>
        <div className="spec">
            {category && <p className="overline"><Link href={'/collection/' + category.slug}>{category.name}</Link></p>}
            <Title>{product.name}</Title>
            <p className="amount">{variant ? <Price value={variant.priceWithTax} currencyCode={currency}/> :
                <PriceRange variants={priced.map(v => ({...v, currencyCode: currency}))}/>}</p>
            <p>{description}</p>
            {fields?.dimensions && <p>{fields.dimensions}</p>}
            {groups.map(group => {
                const key = groupKey(group.code);
                const current = selected.get(key);
                const colors = key === 'color';
                const options = key === 'size' ? [...group.options].sort(sizeOrder) : group.options;
                return <fieldset key={group.id} disabled={bag.busy}>
                    <legend>{group.name}{colors && current && <span id="color"> · {current.name}</span>}{key === 'size' && <button type="button" className="link guide-trigger"
                        onClick={() => setGuide(true)}>{t('guide')}</button>}</legend>
                    <div className={colors ? 'colors' : 'picks sizes'}>
                        {options.map(o => {
                            const possible = product.variants.some(v =>
                                v.options.some(x => x.id === o.id) && inStock(v) &&
                                (key !== 'size' || !color || v.options.some(x => x.id === color.id)));
                            return <button key={o.id} aria-label={o.name} title={o.name}
                                aria-pressed={current?.id === o.id} disabled={!possible} onClick={() => choose(key, o.code)}>
                                {colors && o.customFields?.swatch ? <span className="dot"
                                    style={{backgroundColor: o.customFields.swatch}}/> : o.name}
                            </button>;
                        })}
                    </div>

                </fieldset>;
            })}
            {guide && <Panel title={t('guide')} close={() => setGuide(false)}>
                <div className="padded size-guide">
                    {fields?.dimensions ? <p>{t('one')} · {fields.dimensions}</p> : <>
                        <p>{t('measure')}</p>
                        <table><thead><tr><th>{t('size')}</th><th>{t('bust')}</th></tr></thead>
                            <tbody>{Object.entries({XS:'78–83', S:'84–89', M:'90–95', L:'96–101', XL:'102–109', XXL:'110–118'})
                                .map(([size,range]) => <tr key={size}><th scope="row">{size}</th><td>{range}</td></tr>)}</tbody>
                        </table>
                    </>}
                </div>
            </Panel>}
            <div className="purchase">
                <Quantity value={quantity} change={setQuantity} disabled={!available || bag.busy}/>
                <button className="primary" disabled={!available || bag.busy || bag.order === undefined}
                    onClick={() => variant && bag.change({kind: 'add', id: variant.id, quantity})}>
                    {bag.busy ? t('busy') : t('add')}
                </button>
            </div>
            <p id="availability" role="status" className="subtle">
                {!valid ? t('invalid') :
                    !variant ? (selected.size < groups.length ? t('choose') : t('unavailable')) :
                        available ? t('in') : t('out')}
                {variant && <span> · SKU: {variant.sku}</span>}
            </p>
            {bag.error && <p className="error" role="alert">{bag.error}</p>}
            {(fields?.fabric || fields?.care) && <details>
                <summary>{t('care')}</summary><p>{fields.localFabric || fields.fabric}</p><p>{fields.localCare || fields.care}</p>
            </details>}
            {shown && <details><summary>{t('photo')}</summary><p>{t('shown',{color:shown})}. {t('shared')}</p></details>}
            <details><summary>{t('delivery')}</summary><p>{policy('policyLong')}</p></details>
        </div>
    </div>;
    return modal ? <Panel title={product.name} detail close={() => history.go(-1 - (history.state?.mudanDepth ?? 0))}>
        {content}
    </Panel> : <div className="mudan"><main className="standalone wrap">{content}</main></div>;
}
