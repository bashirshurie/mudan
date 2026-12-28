'use server';

import {destination, saveFlow, type Intent} from '@/features/products/favorite-intent';
import {customerSession} from '../../customer-session';
import {readBag} from '@/features/cart/data';
import {afterAuth} from '../../favorite-flow';
import {revalidatePath} from "next/cache";
import {getTranslations} from 'next-intl/server';

export async function loginAction(prevState: { error?: string } | undefined, formData: FormData, intent?: Intent) {
    const t = await getTranslations('Errors');
    const username = formData.get('username') as string;
    const password = formData.get('password') as string;
    const redirectTo = formData.get('redirectTo') as string | null;

    const before = await readBag().catch(() => null);
    if (typeof username !== 'string' || typeof password !== 'string' || !password) {
        return {error: t('invalidCredentials')};
    }
    // Never forward API exception text or login variables to the client or action logs.
    const result = await customerSession(username.trim().toLowerCase(), password).catch(() => null);
    if (!result) return {error: t('unexpectedError')};
    if (result.token === undefined) return {error: t(result.error)};
    const saving = redirectTo === saveFlow;
    const notice = await afterAuth(result.token, result.signedIn ? null : before, saving ? intent : undefined);
    revalidatePath('/', 'layout');
    return {path: saving ? '/favorites' : destination(redirectTo), notice: saving && !intent ? 'again' : notice};
}
