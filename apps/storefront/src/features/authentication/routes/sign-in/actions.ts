'use server';

import {destination, saveFlow, type Intent} from '@/features/products/favorite-intent';
import {mutate} from '@/platform/vendure/api';
import {LoginMutation} from '@/features/authentication/graphql';
import {setAuthToken} from '@/platform/vendure/auth-token';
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
    const result = await mutate(LoginMutation, {
        username,
        password,
    }, { useAuthToken: true });

    const loginResult = result.data.login;

    if (loginResult.__typename !== 'CurrentUser') {
        if (loginResult.__typename === 'NotVerifiedError') {
            return { error: t('verifyEmailFirst') };
        }
        return { error: t('invalidCredentials') };
    }

    if (!result.token) return {error: t('unexpectedError')};
    await setAuthToken(result.token);
    const saving = redirectTo === saveFlow;
    const notice = await afterAuth(result.token, before, saving ? intent : undefined);
    revalidatePath('/', 'layout');
    return {path: saving ? '/favorites' : destination(redirectTo), notice: saving && !intent ? 'again' : notice};
}
