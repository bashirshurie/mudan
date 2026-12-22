import {getLocale, getTranslations} from 'next-intl/server';
import {getActiveCustomer} from '../customer';
import {Link, redirect} from '@/platform/i18n/navigation';

export default async function AccountHome() {
    const customer = await getActiveCustomer();
    if (!customer) return redirect({href:'/sign-in',locale:await getLocale()});
    const t = await getTranslations('Account');
    return <section className="mudan sheet">
        <p className="overline">{(await getTranslations('Demo'))('notice')}</p>
        <h2>{(await getTranslations('Demo'))('greeting',{name:customer.firstName})}</h2>
        <p>{t('manageAccountInfo')}</p>
        <Link className="primary" href="/account/orders">{t('myOrders')}</Link>
        <Link className="link" href="/account/profile">{t('profile')}</Link>
        <Link className="link" href="/account/addresses">{t('addresses')}</Link>
    </section>;
}
