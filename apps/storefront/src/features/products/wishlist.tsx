'use client';

import {createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {useLocale, useTranslations} from 'next-intl';
import {toast} from 'sonner';
import {Icon, Panel} from '@/components/ui/mudan';
import {Link, usePathname, useRouter} from '@/platform/i18n/navigation';
import {favorites} from './saved';
import {type Selection} from './favorite-intent';
import {beginSave, clearPending, discardAbandonedSave, rememberListing, sessionChannel, takeReturn} from './favorite-session';

type Snapshot = Awaited<ReturnType<typeof favorites>> | {status: 'loading'};
type Context = {
    state: Snapshot;
    busy: boolean;
    prompt: (selection?: Selection) => void;
    change: (selection: Selection, remove: boolean) => void;
    retry: () => void;
    feedback: string;
};
const List = createContext<Context | null>(null);
export const useWishlist = () => useContext(List)!;

export function AuthLinks({selection, close}: {selection?: Selection; close?: () => void}) {
    const t = useTranslations('Save');
    const auth = useTranslations('Demo');
    const locale = useLocale();
    const [error, setError] = useState(false);
    function start(page: 'sign-in' | 'register') {
        if (selection && !beginSave(selection, locale, page)) setError(true);
    }
    return <div className="save-actions">
        <p>{selection ? t('explain') : t('private')}</p>
        {selection ? <>
            <button className="primary" onClick={() => start('sign-in')}>{auth('signIn')}</button>
            <button className="link" onClick={() => start('register')}>{auth('createAccount')}</button>
        </> : <>
            <Link className="primary" onClick={close} href="/sign-in?redirectTo=/favorites">{auth('signIn')}</Link>
            <Link className="link" onClick={close} href="/register?redirectTo=/favorites">{auth('createAccount')}</Link>
        </>}
        {error && <p role="alert">{t('again')}</p>}
        {close && <button className="link" onClick={close}>{t('cancel')}</button>}
    </div>;
}

export function FavoritesProvider({signedIn, children}: {signedIn: boolean; children: ReactNode}) {
    const path = usePathname();
    const router = useRouter();
    const locale = useLocale();
    const t = useTranslations('Save');
    const [state, setState] = useState<Snapshot>({status: signedIn ? 'loading' : 'guest'});
    const [dialog, setDialog] = useState<{selection?: Selection}>();
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState('');
    const serial = useRef(0);
    const locked = useRef(false);
    const details = path === '/favorites';

    const refresh = useCallback(async (action?: Selection & {remove: boolean}) => {
        if (locked.current) return;
        const seq = ++serial.current;
        if (action) {
            locked.current = true;
            setBusy(true);
            setFeedback('');
        }
        const result = await favorites(details, action).catch(() => ({status: 'error' as const}));
        if (seq !== serial.current) return;
        locked.current = false;
        setBusy(false);
        if (action && result.status === 'error') {
            setFeedback(t('failed'));
            toast.error(t('failed'));
            // Reconcile in case the mutation committed but its response was lost.
            const verified = await favorites(details).catch(() => ({status: 'error' as const}));
            if (seq === serial.current) setState(verified);
            return;
        }
        setState(result);
        if (result.status === 'guest' && signedIn) {
            // A stale server session can also leave account and bag data in the layout.
            clearPending();
            document.documentElement.style.visibility = 'hidden';
            location.reload();
            return;
        }
        if (!action) return;
        if (result.status === 'guest') {
            setDialog({selection: action.remove ? undefined : action});
            return;
        }
        const message = t(action.remove ? 'removed' : 'saved');
        setFeedback(message);
        if (!document.querySelector('dialog.detail[open]')) toast.success(message);
    }, [details, signedIn, t]);

    useEffect(() => {
        function clear() {
            ++serial.current;
            locked.current = false;
            setBusy(false);
            setFeedback('');
            setDialog(undefined);
            setState({status: 'guest'});
            clearPending();
            toast.dismiss();
        }
        function invalidate() {
            clear();
            location.reload();
        }
        function show(e: PageTransitionEvent) {
            if (e.persisted) invalidate();
        }
        function hide() {
            // Hide the frozen document before the browser can restore another user's session.
            document.documentElement.style.visibility = 'hidden';
        }
        const channel = sessionChannel();
        channel?.addEventListener('message', invalidate);
        window.addEventListener('mudan-session', clear);
        window.addEventListener('pagehide', hide);
        window.addEventListener('pageshow', show);
        return () => {
            channel?.removeEventListener('message', invalidate);
            window.removeEventListener('mudan-session', clear);
            window.removeEventListener('pagehide', hide);
            window.removeEventListener('pageshow', show);
        };
    }, []);

    useEffect(() => {
        discardAbandonedSave();
        function resume() {
            if (!document.hidden) void refresh();
        }
        const initial = window.setTimeout(() => { if (signedIn || details) void refresh(); }, 0);
        const timer = signedIn ? setInterval(resume, 30000) : undefined;
        window.addEventListener('focus', resume);
        window.addEventListener('popstate', resume);
        document.addEventListener('visibilitychange', resume);
        return () => {
            clearTimeout(initial);
            clearInterval(timer);
            window.removeEventListener('focus', resume);
            window.removeEventListener('popstate', resume);
            document.removeEventListener('visibilitychange', resume);
        };
    }, [signedIn, path, details, refresh]);

    useEffect(() => {
        if (!signedIn || state.status === 'loading') return;
        const view = takeReturn();
        if (!view) return;
        for (const code of view.notice.split(' ')) {
            if (code === 'saved' && !view.modal) toast.success(t('saved'));
            if (code === 'again' || code === 'failed' || code === 'stock') toast.error(t(code));
        }
        if (view.scroll) window.scrollTo(0, view.scroll);
        if (view.modal) {
            const message = view.notice.includes('saved') ? 'saved' : view.notice.includes('failed') ? 'failed' : 'again';
            setTimeout(() => setFeedback(t(message)), 0);
            rememberListing();
            router.push(view.modal, {scroll: false});
            const observer = new MutationObserver(() => {
                const modal = document.querySelector('dialog.detail[open]');
                if (modal) {modal.scrollTop = view.top; observer.disconnect();}
            });
            observer.observe(document.body, {subtree: true, childList: true, attributes: true, attributeFilter: ['open']});
            setTimeout(() => observer.disconnect(), 6000);
        }
    }, [locale, router, t, signedIn, state.status]);

    useEffect(() => {
        if (!feedback) return;
        const timer = setTimeout(() => setFeedback(''), 4500);
        return () => clearTimeout(timer);
    }, [feedback]);

    function prompt(selection?: Selection) {
        clearPending();
        setDialog({selection});
    }
    function close() {clearPending(); setDialog(undefined);}
    return <List.Provider value={{state, busy, prompt, feedback, retry: () => void refresh(),
        change: (selection, remove) => {
            if (state.status === 'guest') prompt(selection);
            else if (state.status === 'error') void refresh();
            else void refresh({...selection, remove});
        }}}>
        {children}
        {dialog && <Panel title={t(dialog.selection ? 'invite' : 'view')} close={close}>
            <div className="padded"><AuthLinks selection={dialog.selection} close={close}/></div>
        </Panel>}
    </List.Provider>;
}

export function Wish({product, variantId, detail}: {detail?: boolean; product: {id: string; name: string}; variantId?: string}) {
    const t = useTranslations('Save');
    const {state, change, busy, feedback} = useWishlist();
    const saved = state.status === 'ready' && state.rows.some(item => item.productId === product.id);
    return <>
        <button type="button" className="iconbtn wish" aria-pressed={saved} disabled={busy || state.status === 'loading'}
            aria-label={state.status === 'error' ? t('retry') : t(saved ? 'remove' : 'save', {name: product.name})}
            onClick={() => change({productId: product.id, variantId}, saved)}><Icon name="heart"/></button>
        {detail && feedback && <span className="save-feedback" role="status">{feedback}</span>}
    </>;
}
