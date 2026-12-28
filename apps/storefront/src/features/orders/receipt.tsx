import {getLocale, getTranslations} from 'next-intl/server';
import {query} from '@/platform/vendure/api';
import {graphql} from '@/platform/vendure/graphql';
import {Link} from '@/platform/i18n/navigation';
import {formatDate} from '@/platform/i18n/format';
import {Price} from '@/features/pricing/price';
import {Draft} from './draft';

const GetReceipt = graphql(`
    query GetReceipt($code: String!) {
        orderByCode(code: $code) {
            code state orderPlacedAt orderContactEmail subTotalWithTax shippingWithTax totalWithTax
            lines { id quantity linePriceWithTax productVariant { sku name } }
            discounts { amountWithTax }
            shippingLines { shippingMethod { code name } }
            payments { method state }
            fulfillments { state trackingCode }
            history(options: { take: 100, sort: { createdAt: ASC } }) { items { id createdAt type data } }
        }
    }
`);

export async function Receipt({code}: {code: string}) {
    const locale = await getLocale();
    const t = await getTranslations('Receipt');
    const a = t;
    const d = await getTranslations('Demo');
    const state = await getTranslations('OrderStatus');
    const data = await query(GetReceipt, {code}, {useAuthToken:true}).catch(() => null);
    const order = data?.data.orderByCode;
    if (!order?.orderPlacedAt) return <div className="mudan wrap commerce"><h1>{t('denied')}</h1></div>;
    const method = order.shippingLines[0]?.shippingMethod;
    const pickup = method?.code === 'mudan-pickup';
    const payment = order.payments?.find(p => ['Authorized','Settled','Cancelled'].includes(p.state));
    const cancelled = order.state === 'Cancelled';
    const events = order.history.items.flatMap(entry => {
        const change = entry.data as {to?: string};
        if (entry.type !== 'ORDER_STATE_TRANSITION' || !change.to ||
            ['AddingItems','ArrangingPayment'].includes(change.to) || !state.has(change.to)) return [];
        return [{id:entry.id, date:entry.createdAt, text: pickup && change.to === 'Delivered' ? t('pickup') : state(change.to)}];
    });
    return <article className="mudan wrap commerce receipt">
        <p className="overline">{d('notice')}</p>
        <h1>{a('order',{code:order.code})}</h1>
        <div className="checkout-grid">
            <section className="sheet">
                <h2>{t('tracking')}</h2>
                <ol className="timeline">
                    <li>{t('placed')}<small>{formatDate(order.orderPlacedAt,'long',locale)}</small></li>
                    {events.map(e => <li key={e.id}>{e.text}<small>{formatDate(e.date,'long',locale)}</small></li>)}
                </ol>
                {order.fulfillments?.filter(f => f.state !== 'Cancelled' && f.trackingCode).map(f =>
                    <p key={f.trackingCode}>{t('number')} · {f.trackingCode}</p>)}
                <a className="link" href={'/' + locale + '/order-confirmation/' + order.code}>{t('track')}</a>
                <Draft code={order.code}/>
            </section>
            <section className="sheet totals">
                <h2>{a('orderSummary')}</h2>
                {order.orderContactEmail && <p className="break-all">{d('orderContact')} · {order.orderContactEmail}</p>}
                {order.lines.map(l => <div className="row" key={l.id}>
                    <div>{l.productVariant.name}<small>{l.productVariant.sku} × {l.quantity}</small></div>
                    <Price value={l.linePriceWithTax}/>
                </div>)}
                {order.discounts.map((item,i) => <div className="row" key={i}>{d('discount')}<Price value={item.amountWithTax}/></div>)}
                <div className="row">{a('subtotal')}<Price value={order.subTotalWithTax}/></div>
                <div className="row">{method?.name}<Price value={order.shippingWithTax}/></div>
                <div className="row total">{a('total')} (USD)<Price value={order.totalWithTax}/></div>
                <p>{payment?.method === 'mudan-cash' ? t('cash') : t('mobile')} · <strong>
                    {cancelled ? state('Cancelled') : payment?.state === 'Settled' ? t('paid') : t('due')}
                </strong></p>
                <p className="subtle">{d('policy')}</p>
                <Link prefetch={false} href="/search" className="primary full">{d('more')}</Link>
            </section>
        </div>
    </article>;
}
