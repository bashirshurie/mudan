import {catalogPath, saveFlow, validIntent, type Intent, type Selection} from './favorite-intent';

const pending = 'mudan.pending-save';
const restore = 'mudan.return-view';
let listing: string | undefined;
let leavingForAuth = false;

export function discardAbandonedSave() {
    // Ignore layout updates in the outgoing document between a heart tap and navigation.
    if (leavingForAuth) return;
    const page = location.pathname.slice(3);
    if (page === '/verify') return;
    if (['/sign-in', '/register', '/verify-pending'].includes(page) &&
        new URLSearchParams(location.search).get('redirectTo') === saveFlow) return;
    clearPending();
}

export function rememberListing() {
    listing = catalogPath(location.pathname.slice(3) + location.search || '/');
}

export function clearPending() {
    try { sessionStorage.removeItem(pending); } catch { /* Session storage is optional. */ }
}

export function beginSave(selection: Selection, locale: string, page: 'sign-in' | 'register') {
    clearPending();
    const modal = document.querySelector('dialog.detail[open]');
    const intent = validIntent({...selection, time: Date.now(), route: location.pathname.slice(3) + location.search || '/',
        background: modal ? listing : undefined, scroll: window.scrollY, top: modal?.scrollTop});
    if (!intent) return false;
    try { sessionStorage.setItem(pending, JSON.stringify(intent)); } catch { return false; }
    leavingForAuth = true;
    location.assign('/' + locale + '/' + page + '?redirectTo=' + saveFlow);
    return true;
}

export function pendingSave() {
    try {
        const intent = validIntent(JSON.parse(sessionStorage.getItem(pending) ?? 'null'));
        if (!intent) clearPending();
        return intent;
    } catch { clearPending(); }
}

// Use the same channel for sending and listening. It never delivers its own messages.
let channel: BroadcastChannel | undefined;
export function sessionChannel() {
    if ('BroadcastChannel' in window) return channel ??= new BroadcastChannel('mudan-session');
}

export function sessionChanged(broadcast = true) {
    clearPending();
    window.dispatchEvent(new Event('mudan-session'));
    if (broadcast) sessionChannel()?.postMessage('changed');
}

export function finishLogin(locale: string, path: string, notice: string, intent?: Intent) {
    sessionChanged();
    const route = intent?.background ?? intent?.route ?? path;
    // The return record has no save capability, customer identifiers or credentials.
    try {
        sessionStorage.setItem(restore, JSON.stringify({route, notice, time: Date.now(),
            modal: intent?.background && intent.route, scroll: intent?.scroll, top: intent?.top}));
    } catch { /* Navigation still works. */ }
    location.replace('/' + locale + (catalogPath(route) ?? path));
}

export function takeReturn() {
    try {
        const raw = sessionStorage.getItem(restore);
        if (!raw) return;
        const view = JSON.parse(raw);
        // A cookie update can remount the layout on the outgoing sign-in page.
        if (view.route !== (location.pathname.slice(3) + location.search || '/')) return;
        sessionStorage.removeItem(restore);
        if (Math.abs(Date.now() - Number(view.time)) > 60000) return;
        const modal = catalogPath(view.modal);
        return {notice: String(view.notice), scroll: Number(view.scroll) || 0, top: Number(view.top) || 0,
            modal: modal?.startsWith('/product/') ? modal : undefined};
    } catch { return; }
}
