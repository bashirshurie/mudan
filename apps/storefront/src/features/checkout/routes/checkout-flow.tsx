'use client';

import {useEffect, useRef, useState} from 'react';
import {useLocale, useTranslations} from 'next-intl';
import {Link, useRouter} from '@/platform/i18n/navigation';
import {Price} from '@/features/pricing/price';
import {CouponControls, useBag} from '@/features/cart/bag';
import {contactIssues} from '../validation';
import type {CheckoutOrder} from './types';
import {submitDemo, quoteDelivery} from './actions';

type Choice = {code: string; name: string; description?: string | null};
type Shipping = Choice & {id: string; priceWithTax: number};
type Contact = {firstName: string; lastName: string; emailAddress: string};
const defaults = {shipping: 'mudan-delivery', method: 'mudan-mobile', scenario: 'success'};

export default function CheckoutFlow({order, addresses, shippingMethods, paymentMethods, customer}: {
    order: CheckoutOrder; addresses: string[]; shippingMethods: Shipping[]; paymentMethods: Choice[];
    customer?: Contact | null;
}) {
    const t = useTranslations('Checkout');
    const d = useTranslations('Demo');
    const locale = useLocale();
    const router = useRouter();
    // Cross the authentication boundary with a fresh document. A prefetched
    // sign-in page can otherwise reuse a form without its checkout destination.
    const signIn = `/${locale}/sign-in?redirectTo=/checkout`;
    const register = `/${locale}/register?redirectTo=/checkout`;
    const bag = useBag();
    const key = 'mudan.checkout.' + order.id;
    const [choices, setChoices] = useState(defaults);
    const [review, setReview] = useState<Awaited<ReturnType<typeof quoteDelivery>>>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const recovery = useRef<HTMLDivElement>(null);
    const lock = useRef(false);
    const form = useRef<HTMLFormElement>(null);
    const [attempted, setAttempted] = useState(false);
    const [contact, setContact] = useState({
        firstName: customer?.firstName ?? order.customer?.firstName ?? '',
        lastName: customer?.lastName ?? order.customer?.lastName ?? '',
        email: customer?.emailAddress ?? order.customer?.emailAddress ?? '',
        street: order.shippingAddress?.streetLine1 ?? addresses[0] ?? '',
    });
    useEffect(() => {
        try {
            const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
            if (saved) setChoices({shipping:saved.shipping, method:saved.method, scenario:saved.scenario});
        } catch { /* Storage can be unavailable. */ }
    }, [key]);
    useEffect(() => {
        if (error === 'signIn' || error === 'conflict') recovery.current?.focus();
    }, [error]);
    function choose(patch: Partial<typeof defaults>) {
        const next = {...choices, ...patch};
        setChoices(next);
        try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* Optional. */ }
    }
    const shipping = shippingMethods.find(m => m.code === choices.shipping);
    const payment = paymentMethods.find(m => m.code === choices.method);
    const delivery = choices.shipping === 'mudan-delivery';
    const issues = attempted ? contactIssues(contact, delivery) : {};
    const fee = review?.shippingWithTax ?? shipping?.priceWithTax ?? 0;
    const total = review?.totalWithTax ?? (order.subTotalWithTax + fee);
    const changed = bag.order !== undefined && (bag.order?.id !== order.id ||
        bag.order?.totalQuantity !== order.totalQuantity || bag.order?.subTotalWithTax !== order.subTotalWithTax);
    async function submit() {
        if (lock.current || bag.busy) return;
        setError('');
        const first = Object.keys(contactIssues(contact, delivery))[0];
        setAttempted(true);
        if (first) {
            requestAnimationFrame(() => {
                const input = form.current?.elements.namedItem(first);
                if (input instanceof HTMLInputElement) {
                    input.focus({preventScroll: true});
                    input.scrollIntoView({block: 'center', behavior: 'instant'});
                }
            });
            return;
        }
        if (!shipping || !payment || changed) {setError('changed'); return;}
        lock.current = true;
        setBusy(true);
        if (!review) {
            const quote = await quoteDelivery(shipping.id).catch(() => null);
            lock.current = false;
            setBusy(false);
            if (!quote || quote.id !== order.id || quote.subTotalWithTax !== order.subTotalWithTax ||
                quote.lines.length !== order.lines.length || quote.lines.some(l =>
                    !order.lines.some(o => o.id === l.id && o.quantity === l.quantity && o.linePriceWithTax === l.linePriceWithTax))) {
                setError('changed');
                router.refresh();
                return;
            }
            setReview(quote);
            return;
        }
        const result = await submitDemo({...contact, ...choices, orderId:order.id,
            street: delivery ? contact.street : '',
            review: JSON.stringify([total,fee,review.lines.map(l => [l.id,l.quantity,l.linePriceWithTax]).sort()]),
        }).catch(() => ({status: 'error', code: null}));
        if (result.code) {
            try {sessionStorage.removeItem(key);} catch { /* Optional. */ }
            window.location.replace('/' + locale + '/order-confirmation/' + encodeURIComponent(result.code));
            return;
        }
        setBusy(false);
        lock.current = false;
        setError(result.status);
        setReview(null);
        router.refresh();
    }
    function field(key: keyof typeof contact, label: string) {
        const issue = issues[key];
        const id = 'checkout-' + key;
        const orderEmail = !!customer && key === 'email';
        return <div key={key} className="checkout-field">
            <label htmlFor={id}>{label}</label>
            <input id={id} name={key} placeholder={{firstName: 'Ali', lastName: 'Ahmed', email: 'ali@example.com', street: locale === 'so' ? 'Wadada Maka Al-Mukarama, Muqdisho' : 'Maka Al-Mukarama Road, Mogadishu'}[key]} aria-invalid={issue ? true : undefined}
                aria-describedby={issue ? id + '-error' : orderEmail ? id + '-help' : undefined}
                required type={key === 'email' ? 'email' : 'text'} value={contact[key]}
                maxLength={key === 'email' ? 180 : key === 'street' ? 160 : 60}
                onChange={e => {
                    if (key === 'email') setError('');
                    setContact({...contact,[key]:e.target.value});
                }}/>
            {orderEmail && <p id={id + '-help'} className="subtle">{d('contactHelp')}</p>}
            {issue && <span id={id + '-error'} className="field-error">{t(issue)}</span>}
        </div>;
    }
    return <main className="mudan wrap commerce">
        <p className="overline">{d('notice')}</p>
        <h1>{review ? t('reviewYourOrder') : t('pageTitle')}</h1>
        <form ref={form} className="checkout-grid" noValidate onSubmit={e => {e.preventDefault(); void submit();}}>
            <section className="sheet">
                {review ? <>
                    <h2>{t('contactInformation')}</h2>
                    <p>{contact.firstName} {contact.lastName}<br/>{d('orderContact')} · {contact.email}</p>
                    <h2>{t('deliveryMethod')}</h2>
                    <p>{shipping?.name} · {shipping?.description}</p>
                    {delivery && <p>{contact.street}, {d('city')}</p>}
                    <h2>{t('paymentMethod')}</h2><p>{payment?.name}</p>
                    <button type="button" className="link" disabled={busy} onClick={() => setReview(null)}>{t('edit')}</button>
                </> : <>
                    <h2>{t('contactInformation')}</h2>
                    {!customer && <div className="guest-path">
                        <button type="button" className="link" onClick={() => document.getElementById('checkout-firstName')?.focus()}>
                            {d('guest')}
                        </button>
                        <div><a className="link" href={signIn}>{d('signIn')}</a>
                            {' · '}<a className="link" href={register}>{d('createAccount')}</a></div>
                    </div>}
                    {Object.keys(issues).length > 0 &&
                        <p role="alert" className="validation-summary">{t('checkFields')}</p>}
                    <div className="contact-fields">
                        {field('firstName',t('firstName'))}{field('lastName',t('lastName'))}
                    </div>
                    {field('email',customer ? d('orderContact') : t('emailAddress'))}
                    {!customer && (error === 'signIn' || error === 'conflict') &&
                        <div ref={recovery} role="alert" tabIndex={-1} className="checkout-recovery">
                            {error === 'signIn' ? <>
                                <strong>{d('accountQuestion')}</strong>
                                <p>{d('checkoutLogin')}</p>
                                <a className="primary" href={signIn}>{d('signIn')}</a>
                            </> : <>
                                <p>{d('conflict')}</p>
                                <button type="button" className="link"
                                    onClick={() => document.getElementById('checkout-email')?.focus()}>{d('reviewEmail')}</button>
                            </>}
                        </div>}
                    <fieldset><legend>{t('deliveryMethod')}</legend>
                        {shippingMethods.map(m => <label key={m.code} className="method">
                            <input type="radio" name="shipping" value={m.code} checked={choices.shipping === m.code}
                                onChange={() => choose({shipping:m.code})}/>
                            <span>{m.name} · {m.description}</span><Price value={m.priceWithTax}/>
                        </label>)}
                        {delivery && <>
                            {!!addresses.length && <label>{d('saved')}<select value="" onChange={e => setContact({...contact,street:e.target.value})}>
                                <option value="">{d('saved')}</option>
                                {addresses.map(a => <option key={a}>{a}</option>)}
                            </select></label>}
                            {field('street',t('streetAddress') + ' · ' + d('city'))}
                        </>}
                    </fieldset>
                    <fieldset><legend>{t('paymentMethod')}</legend>
                        {paymentMethods.map(m => <label key={m.code} className="method">
                            <input type="radio" name="payment" value={m.code} checked={choices.method === m.code}
                                onChange={() => choose({method:m.code})}/>{m.name}
                        </label>)}
                        {choices.method === 'mudan-mobile' && <label>{d('scenario')}
                            <select name="scenario" value={choices.scenario} onChange={e => choose({scenario:e.target.value})}>
                                {['success','decline','error'].map(s => <option key={s} value={s}>{d('test'+s)}</option>)}
                            </select>
                        </label>}
                    </fieldset>
                </>}
            </section>
            <section className="sheet totals">
                <h2>{t('orderSummary')}</h2>
                {order.lines.map(line => <div className="row" key={line.id}>
                    <div>{line.productVariant.name}<small>{line.productVariant.sku} × {line.quantity}</small></div>
                    <Price value={line.linePriceWithTax}/>
                </div>)}
                {order.discounts.map((item,i) => <div className="row" key={i}>{d('discount')}<Price value={item.amountWithTax}/></div>)}
                <div className="row">{t('subtotal')}<Price value={order.subTotalWithTax}/></div>
                <div className="row">{shipping?.name ?? t('shipping')}<Price value={fee}/></div>
                <div className="row total" aria-live="polite">{t('total')} ({order.currencyCode})<Price value={total}/></div>
                {!review && <CouponControls codes={order.couponCodes} disabled={busy} checkout/>}
                <p className="subtle">{d('policy')}</p>
                {((error && !['signIn','conflict'].includes(error)) || changed) &&
                    <p role="alert" className="error">{d(changed ? 'changed' : error)}</p>}
                <button type="submit" disabled={busy || bag.busy || changed || !shipping || !payment} className="primary full">
                    {busy ? d('working') : review ? d('place') : t('continueToReview')}
                </button>
                <Link className="link" href="/cart">{d('bag')}</Link>
            </section>
        </form>
    </main>;
}
