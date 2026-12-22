'use client';
import {useTranslations} from 'next-intl';

import {Link} from '@/platform/i18n/navigation';
import {LoginButton} from './navigation/navbar/login-button';
import {useNavigation} from './navigation/navbar';

export function Footer() {
    const t = useTranslations('Care');
    const {open, signedIn} = useNavigation();
    return <footer className="mudan">
        <div className="wrap foot">
            <section>
                <Link className="brand" href="/">MUDAN</Link>
                <p>{t('tagline')}</p>
                <p className="subtle">{t('notice')}</p>
            </section>
            <section>
                <h3>{t('shopping')}</h3>
                <button onClick={() => open('wishlist')}>{t('wishlist')}</button>
                <Link href="/cart">{t('bag')}</Link>
                <Link href="/account/orders">{t('orders')}</Link>
            </section>
            <section>
                <h3>{t('care')}</h3>
                <button onClick={() => open('delivery')}>{t('returns')}</button>
                <button onClick={() => open('privacy')}>{t('privacy')}</button>
                <Link href={signedIn ? "/account" : "/sign-in"}>{t('account')}</Link>
                {signedIn && <LoginButton isLoggedIn/>}
            </section>
        </div>
    </footer>;
}
