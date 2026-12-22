export type Selection = {productId: string; variantId?: string};
export type Intent = Selection & {time: number; route: string; background?: string; scroll: number; top: number};
export const lifetime = 10 * 60 * 1000;
export const saveFlow = '/favorites/save';

export function destination(value: unknown) {
    return typeof value === 'string' && /^\/(?:checkout|cart|favorites|account(?:\/(?:profile|addresses|orders))?)$/.test(value)
        ? value : '/';
}

export function catalogPath(value: unknown): string | undefined {
    if (typeof value !== 'string' || value.length > 1024) return;
    const [path, query] = value.split('?');
    if (!/^\/(?:search|favorites|(?:collection|product)\/[a-z0-9-]+)?$/.test(path)) return;
    const clean = new URLSearchParams();
    for (const [key, entry] of new URLSearchParams(query)) {
        if (/^(?:(?:[a-z0-9-]+-)?(?:color|size)|price|sort|page|facets|category)$/.test(key) &&
            /^[a-z0-9-]{1,50}$/i.test(entry)) clean.append(key, entry);
    }
    return path + (clean.size ? '?' + clean : '');
}

export function validIntent(input: unknown, now = Date.now()): Intent | undefined {
    if (!input || typeof input !== 'object') return;
    const i = input as Intent;
    const id = (v: unknown) => typeof v === 'string' && /^[1-9]\d{0,9}$/.test(v) && Number(v) <= 2147483647;
    const route = catalogPath(i.route);
    if (!id(i.productId) || (i.variantId != null && !id(i.variantId)) || !route ||
        !Number.isSafeInteger(i.time) || now < i.time || now - i.time >= lifetime) return;
    const position = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(100000, n)) : 0;
    return {productId: i.productId, variantId: i.variantId, time: i.time, route,
        background: route.startsWith('/product/') ? catalogPath(i.background) : undefined,
        scroll: position(i.scroll), top: position(i.top)};
}
