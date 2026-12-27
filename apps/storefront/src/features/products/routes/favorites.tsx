'use client';

import {useTranslations} from 'next-intl';
import {Link} from '@/platform/i18n/navigation';
import {StoreLoading} from '@/components/ui/store-loading';
import {Icon, Photo} from '@/components/ui/mudan';
import {Price} from '@/features/pricing/price';
import {useBag} from '@/features/cart/bag';
import {AuthLinks, useWishlist} from '../wishlist';
import {ProductLink} from '../product-link';
import {PriceRange} from '../price-range';
import {inStock, groupKey} from '../options';
import type {CardData} from '../card-data';

function SavedItem({product, variantId}: {product: CardData; variantId?: string | null}) {
    const t = useTranslations('Save');
    const a = useTranslations('Availability');
    const add = useTranslations('Detail');
    const {change, busy} = useWishlist();
    const bag = useBag();
    const {name, variants, optionGroups, featuredAsset} = product;
    const available = variants.filter(inStock);
    const selected = available.find(v => v.id === variantId);
    const options = (variant: CardData['variants'][number]) => optionGroups.flatMap(group =>
        group.options.filter(o => variant.options.some(entry => entry.id === o.id))
            .map(o => ({key: groupKey(group.code), code: o.code, name: o.name})));
    const params = selected ? new URLSearchParams(options(selected).map(o => [o.key, o.code])) : null;
    const href = '/product/' + product.slug + (params?.size ? '?' + params : '');
    return <article className="favorite-item">
        <ProductLink href={href}>
            <span className="frame"><Photo src={selected?.featuredAsset?.preview ?? featuredAsset?.preview} alt={name}/></span>
            <h2>{name}</h2>
        </ProductLink>
        <div className="row">
            {selected ? <Price value={selected.priceWithTax} currencyCode={selected.currencyCode}/> : <PriceRange variants={variants}/>}
            <span className="subtle">{a(available.length ? 'stock' : 'out')}</span>
        </div>
        {variantId && !selected && <p role="status">{t('reselect')}</p>}
        {!!available.length && <>
            <select aria-label={t('choice') + ' · ' + name} value={selected?.id ?? ''} disabled={bag.busy || busy}
                onChange={event => {
                    const id = event.target.value;
                    change({productId: product.id, variantId: id}, false);
                }}>
                <option value="" disabled>{t('choice')}</option>
                {available.map(v => <option key={v.id} value={v.id}>{options(v).map(o => o.name).join(' · ')}</option>)}
            </select>
            <button className="primary" disabled={!selected || busy || bag.busy || bag.order === undefined}
                onClick={() => selected && bag.change({kind: 'add', id: selected.id, quantity: 1})}>
                {add(bag.busy ? 'busy' : 'add')}
            </button>
        </>}
        <button className="link" disabled={busy} aria-label={t('remove', {name})}
            onClick={() => change({productId: product.id}, true)}>{t('remove', {name})}</button>
    </article>;
}

export default function FavoritesPage() {
    const {state, retry, change, busy} = useWishlist();
    const t = useTranslations('Save');
    const bag = useBag();
    return <main className="mudan wrap commerce favorites">
        <p className="overline"><Link prefetch={false} href="/search">{t('shop')}</Link></p>
        <h1>{t('full')}{state.status === 'ready' && ' (' + state.rows.length + ')'}</h1>
        {(state.status === 'loading' || (state.status === 'ready' && !state.details)) && <StoreLoading layout="favorites"/>}
        {state.status === 'error' && <div role="alert"><p>{t('failed')}</p>
            <button className="link" onClick={retry}>{t('tryAgain')}</button></div>}
        {state.status === 'guest' && <AuthLinks/>}
        {state.status === 'ready' && state.details && (!state.rows.length ?
            <div className="empty"><Icon name="heart"/><h2>{t('empty')}</h2>
                <p>{t('heart')}</p><Link className="primary" prefetch={false} href="/search">{t('all')}</Link></div> :
            <>
                <p className="subtle">{t('reserve')}</p>
                {bag.error && <p role="alert" className="error">{bag.error}</p>}
                <div className="favorite-list" aria-busy={busy}>
                    {state.rows.map(({productId, variantId}) => {
                        const product = state.cards.find(card => card.id === productId);
                        return product ? <SavedItem key={productId} product={product} variantId={variantId}/> :
                            <article key={productId} className="favorite-item">
                                <p>{t('unavailable')}</p>
                                <button className="link" disabled={busy} onClick={() => change({productId}, true)}>
                                    {t('removeItem')}
                                </button>
                            </article>;
                    })}
                </div>
            </>)}
    </main>;
}
