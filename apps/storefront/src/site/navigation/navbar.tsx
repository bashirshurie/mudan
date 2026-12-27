'use client';
import {useTranslations} from 'next-intl';

import {createContext, useContext, useState, type ReactNode} from 'react';
import {Link, usePathname, useRouter} from '@/platform/i18n/navigation';
import {Icon, Panel} from '@/components/ui/mudan';
import {useBag} from '@/features/cart/bag';
import {useWishlist} from '@/features/products/wishlist';
import {LoginButton} from './navbar/login-button';
import {LanguagePicker} from './navbar/language-picker';
type Drawer = 'menu' | 'search' | 'account' | 'wishlist' | 'story' | 'privacy' | 'delivery';
type Collection = {id: string; slug: string; name: string};
const NavigationContext = createContext<{collections: Collection[]; signedIn: boolean; open: (d: Drawer) => void} | null>(null);
export const useNavigation = () => useContext(NavigationContext)!;

function Account({signedIn}: {signedIn: boolean}) {
    const t = useTranslations('ShopNav');
    const auth = useTranslations('Auth');
    return <div className="padded menu">
        {signedIn ? <>
            <Link href="/account/profile">{t('profile')}</Link>
            <Link href="/account/orders">{t('orders')}</Link>
            <Link href="/account/addresses">{t('addresses')}</Link>
            <Link href="/favorites">{t('wishlist')}</Link>
            <LoginButton isLoggedIn/>
        </> : <>
            <Link href="/sign-in">{auth('signIn')}</Link>
            <Link href="/register">{auth('createAccount')}</Link>
            <Link href="/forgot-password">{auth('forgotPassword')}</Link>
        </>}
    </div>;
}

function Links() {
    const t = useTranslations('ShopNav');
    const path = usePathname();
    const {collections, open} = useNavigation();
    return <>
        <Link prefetch={false} href="/search" aria-current={path === '/' || path === '/search' ? 'page' : undefined}>{t('all')}</Link>
        {collections.map(c => <Link key={c.id} href={'/collection/' + c.slug}
            aria-current={path === '/collection/' + c.slug ? 'page' : undefined}>{c.name}</Link>)}
        <button onClick={() => open('story')}>{t('story')}</button>
    </>;
}

export function Navigation({children, collections}: {children: ReactNode; collections: Collection[]}) {
    const t = useTranslations('ShopNav');
    const {state, prompt} = useWishlist();
    const signedIn = state.status === 'ready';
    const [drawer, setDrawer] = useState<Drawer>();
    const router = useRouter();
    function close() {setDrawer(undefined);}
    function open(name: Drawer) {
        if (name !== 'wishlist') return setDrawer(name);
        if (state.status === 'guest') return prompt();
        router.push('/favorites');
    }
    return <NavigationContext.Provider value={{collections, signedIn, open}}>
        {children}
        {drawer && <Panel title={t(drawer)} close={close}>
            <div className={'padded ' + drawer} onClick={event => {
                if ((event.target as Element).closest('a')) close();
            }}>
                {drawer === 'menu' && <><LanguagePicker full/><Links/></>}
                {drawer === 'search' && <form className="searchline" role="search" onSubmit={e => {
                    e.preventDefault();
                    const term = String(new FormData(e.currentTarget).get('q') ?? '').trim();
                    if (/@|https?:|www\.|\d(?:[\s()+-]*\d){6,}|\b(password|token|secret|api[_ -]?key|order number)\b/i.test(term)) {
                        const field = e.currentTarget.querySelector('input');
                        field?.setCustomValidity(t('shoppingOnly'));
                        field?.reportValidity();
                        return;
                    }
                    close();
                    const current = new URL(location.href);
                    const next = current.pathname.endsWith('/search') ? current.searchParams : new URLSearchParams();
                    next.delete('page');
                    if (term) next.set('q', term);
                    else next.delete('q');
                    router.push(next.size ? '/search?' + next : '/search');
                }}>
                    <input type="search" name="q" defaultValue={new URLSearchParams(window.location.search).get('q') ?? ''} maxLength={240} autoComplete="off" onInput={e => e.currentTarget.setCustomValidity('')}
                        ref={node => {node?.focus();}} placeholder={t('placeholder')} aria-label={t('products')}/>
                    <button className="iconbtn" aria-label={t('search')}><Icon name="search"/></button>
                </form>}
                {drawer === 'account' && <Account signedIn={signedIn}/>}
                {drawer === 'story' && <>
                    <p className="overline">MUDAN</p>
                    <p>{t('about')}</p>
                    <p>{t('project')}</p>
                    <Link className="primary" prefetch={false} href="/search">{t('all')}</Link>
                </>}
                {drawer === 'privacy' && <>
                    <p>{t('storage')}</p>
                    <p>{t('fiction')}</p>
                </>}
                {drawer === 'delivery' && <p>{t('policy')}</p>}
            </div>
        </Panel>}
    </NavigationContext.Provider>;
}

export function Navbar() {
    const t = useTranslations('ShopNav');
    const {open} = useNavigation();
    const {state} = useWishlist();
    const count = state.status === 'ready' ? state.rows.length : 0;
    const bag = useBag();
    return <header id="mast" className="mudan">
        <a href="#content" className="skip">{t('skip')}</a>
        <div className="wrap mast">
            <Link href="/" className="brand">MUDAN</Link>
            <nav aria-label={t('store')}><Links/></nav>
            <button className="iconbtn mobile" aria-label={t('menu')} onClick={() => open('menu')}><Icon name="menu"/></button>
            <div className="tools"><LanguagePicker/>
                <button className="iconbtn" aria-label={t('search')} onClick={() => open('search')}><Icon name="search"/></button>
                <button className="iconbtn" aria-label={t('account')} disabled={state.status === 'loading'}
                    onClick={() => open('account')}><Icon name="account"/></button>
                <button className="iconbtn" aria-label={t('wishlist') + ', ' + count}
                    onClick={() => open('wishlist')}><Icon name="heart"/>
                    {!!count && <span className="badge" aria-live="polite">{count}</span>}</button>
                <button className="iconbtn" aria-label={t('bag') + ', ' + (bag.order?.totalQuantity ?? 0)} onClick={bag.open}>
                    <Icon name="bag"/><span className="badge" aria-live="polite">{bag.order?.totalQuantity ?? 0}</span>
                </button>
            </div>
        </div>
    </header>;
}
