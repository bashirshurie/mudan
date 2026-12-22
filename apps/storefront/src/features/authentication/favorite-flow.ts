import 'server-only';
import {createHmac, randomBytes} from 'node:crypto';
import {cookies} from 'next/headers';
import {favoriteRows} from '@/features/products/favorite-data';
import {lifetime, validIntent, type Intent} from '@/features/products/favorite-intent';
import {readBag, type Order} from '@/features/cart/data';

// A restart or a different registration invalidates the optional save, never the verification.
const runtime = globalThis as typeof globalThis & {mudanRegistrationKey?: Buffer};
const key = runtime.mudanRegistrationKey ??= randomBytes(32);
const marker = 'mudan-registration';
function binding(email: string, intent: Intent) {
    return createHmac('sha256', key).update(JSON.stringify([email.trim().toLowerCase(), intent])).digest('hex');
}

export async function bindRegistration(email: string, input?: Intent) {
    const jar = await cookies();
    const intent = validIntent(input);
    if (!intent) return jar.delete(marker);
    jar.set(marker, binding(email, intent), {httpOnly: true, sameSite: 'lax', path: '/', maxAge: lifetime / 1000});
}

export async function afterAuth(token: string, before: Order, input?: Intent, verifiedEmail?: string) {
    const jar = await cookies();
    const expected = jar.get(marker)?.value;
    jar.delete(marker);
    const intent = validIntent(input);
    const bound = !verifiedEmail || (intent && expected === binding(verifiedEmail, intent));
    let notice = input ? 'again' : '';
    if (intent && bound) {
        try {
            await favoriteRows({productId: intent.productId, variantId: intent.variantId}, token);
            notice = 'saved';
        } catch { notice = 'failed'; }
    }
    if (before?.lines.length) {
        const order = await readBag().catch(() => null);
        if (before.lines.some(line => !order?.lines.some(next => next.productVariant.id === line.productVariant.id &&
            next.quantity === line.quantity))) notice += ' stock';
    }
    return notice;
}
