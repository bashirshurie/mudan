'use client';
import {useTranslations} from 'next-intl';

import {createContext, useContext, useRef, useState, type ReactNode} from 'react';
import {Link, useRouter} from '@/platform/i18n/navigation';
import {Icon, Panel, Photo, Quantity, Retry} from '@/components/ui/mudan';
import {Price} from '@/features/pricing/price';
import {groupKey} from '@/features/products/options';
import type {Order} from './data';
import {changeBag} from './routes/actions';

type Change = Parameters<typeof changeBag>[0];
type BagState = {
    order?: Order;
    busy: boolean;
    error?: string;
    change: (action: Change) => Promise<void>;
    open: () => void;
};
const BagContext = createContext<BagState | null>(null);
export const useBag = () => useContext(BagContext)!;

export function BagProvider({initial, children}: {initial?: Order; children: ReactNode}) {
    const t = useTranslations('Bag');
    const [order, setOrder] = useState(initial); // Local mutations reconcile against the authenticated Shop API.
    const [previous, setPrevious] = useState(initial);
    if (previous !== initial) {
        setPrevious(initial);
        setOrder(initial);
    }
    const [error, setError] = useState<string>();
    const [busy, setBusy] = useState(false);
    const [drawer, setDrawer] = useState<'added' | 'open'>();
    const lock = useRef(false);

    async function change(action: Change) {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setError(undefined);
        try {
            const result = await changeBag(action);
            if ('order' in result) setOrder(result.order);
            setError(result.error);
            if (action.kind === 'add' && !result.error) setDrawer('added');
            else if (drawer) setDrawer('open');
        } catch {
            setError(t('failed'));
        } finally {
            setBusy(false);
            lock.current = false;
        }
    }
    function close() {setDrawer(undefined); setError(undefined);}
    return <BagContext.Provider value={{order, busy, error, change, open: () => setDrawer('open')}}>
        {children}
        {drawer && <Panel title={t('bag') + ' (' + (order?.totalQuantity ?? 0) + ')'} close={close}>
            <Bag close={close} added={drawer === 'added'}/>
        </Panel>}
    </BagContext.Provider>;
}

// Also used inside the checkout form. Enter applies the code without submitting the order.
export function CouponControls({codes, disabled, checkout = false}: {
    codes: readonly string[]; disabled?: boolean; checkout?: boolean;
}) {
    const {change, busy, error} = useBag();
    const router = useRouter();
    const t = useTranslations('Bag');
    const [value, setValue] = useState('');
    async function apply(kind: 'apply' | 'clear', id: string) {
        if (busy || disabled || !id) return;
        await change({kind, id});
        if (checkout) router.refresh();
        setValue('');
    }
    return <details open={checkout || codes.length > 0}>
        <summary>{t('code')}</summary>
        {codes.map(id => <button type="button" key={id} className="link" disabled={busy || disabled}
            onClick={() => apply('clear', id)}>{t('remove')} {id}</button>)}
        <div className="searchline">
            <input aria-label={t('code')} maxLength={128} value={value} disabled={busy || disabled}
                onChange={e => setValue(e.target.value)} onKeyDown={e => {
                    if (e.key === 'Enter') {e.preventDefault(); void apply('apply', value.trim());}
                }}/>
            <button type="button" className="primary" disabled={busy || disabled || !value.trim()}
                onClick={() => apply('apply', value.trim())}>{t('apply')}</button>
        </div>
        {checkout && error && <p role="alert" className="error">{error}</p>}
    </details>;
}

export function Bag({close, added}: {close?: () => void; added?: boolean}) {
    const t = useTranslations('Bag');
    const {order, busy, error, change} = useBag();
    if (order === undefined) return <Retry message={t('missing')}/>;
    if (!order?.lines.length) return <div className="empty">
        <Icon name="bag"/><h3>{t('empty')}</h3><p>{t('explore')}</p>
        <Link className="primary" prefetch={false} href="/search" onClick={close}>{t('shop')}</Link>
    </div>;
    const price = (value: number) => <Price value={value} currencyCode={order.currencyCode}/>;
    return <>
        <div className="padded cart-items" aria-busy={busy}>
            {added && <div role="status" className="notice"><Icon name="check"/>{t('added')}</div>}
            {order.lines.map(line => {
                const variant = line.productVariant;
                const product = variant.product;
                const ordered = [...variant.options].sort((a, b) => groupKey(a.group.code).localeCompare(groupKey(b.group.code)));
                const options = new URLSearchParams(ordered.map(o => [groupKey(o.group.code), o.code]));
                return <div className="line" key={line.id}>
                    <Link href={'/product/' + product.slug + '?' + options} onClick={close} prefetch={false}>
                        <Photo src={variant.featuredAsset?.preview ?? product.featuredAsset?.preview} alt={product.name}/>
                    </Link>
                    <div className="line-info">
                        <div className="row"><strong>{product.name}</strong><span>{price(line.linePriceWithTax)}</span></div>
                        <small>{ordered.map(o => o.name).join(' · ')} · {price(line.unitPriceWithTax)} {t('each')}</small>
                        <small>{variant.sku}</small>
                        {!variant.featuredAsset && product.customFields?.shownColor && <small>{t('shown',{color:
                            product.optionGroups.flatMap(g => g.options).find(o => o.code === product.customFields?.shownColor?.toLowerCase())?.name ?? product.customFields.shownColor})}</small>}
                        <div className="row">
                            <Quantity disabled={busy} value={line.quantity}
                                change={quantity => change({kind: 'adjust', id: line.id, quantity})}/>
                            <button className="link" disabled={busy} onClick={() => change({kind: 'remove', id: line.id})}>{t('remove')}</button>
                        </div>
                    </div>
                </div>;
            })}
            {!close && <CouponControls codes={order.couponCodes}/>}
        </div>
        <div className="bottom">
            {error && <p role="alert" className="error">{error}</p>}
            <div className="summary" aria-live="polite">
                <div><span>{t('subtotal')}</span>{price(order.subTotalWithTax)}</div>
                {order.discounts.map((d, i) => <div key={i}><span>{t('discount')}</span>{price(d.amountWithTax)}</div>)}
                {!!order.shippingLines.length && <>
                    <div><span>{t('delivery')}</span>{price(order.shippingWithTax)}</div>
                    <div className="total"><span>{t('total')} ({order.currencyCode})</span>{price(order.totalWithTax)}</div>
                </>}
            </div>
            <p className="subtle">{t('demo')}</p>
            {busy ? <button disabled className="primary full">{t('updating')}</button> :
                <Link href="/checkout" prefetch={false} onClick={close} className="primary full">{t('checkout')}</Link>}
            {close && <div className="row">
                <Link className="link" href="/cart" onClick={close}>{t('view')}</Link>
                <button className="link" onClick={close}>{t('more')}</button>
            </div>}
        </div>
    </>;
}
