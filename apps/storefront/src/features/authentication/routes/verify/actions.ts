'use server';

import {afterAuth} from '../../favorite-flow';
import {readBag} from '@/features/cart/data';
import type {Intent} from '@/features/products/favorite-intent';
import {mutate} from '@/platform/vendure/api';
import {VerifyCustomerAccountMutation} from '@/features/authentication/graphql';
import {setAuthToken} from '@/platform/vendure/auth-token';
import {getTranslations} from 'next-intl/server';

export async function verifyAccountAction(token: string, password?: string, intent?: Intent) {
    const t = await getTranslations('Errors');

    if (!token) {
        return {error: t('verificationTokenRequired')};
    }

    try {
        const before = await readBag().catch(() => null);
        const result = await mutate(VerifyCustomerAccountMutation, {
            token,
            password: password || undefined,
        }, {useAuthToken: true});

        const verifyResult = result.data.verifyCustomerAccount;

        if (verifyResult.__typename !== 'CurrentUser') {
            return {error: t('unexpectedError')};
        }

        if (!result.token) return {error: t('unexpectedError')};
        await setAuthToken(result.token);
        const notice = await afterAuth(result.token, before, intent, verifyResult.identifier);
        return {success: true, notice};
    } catch {
        return {error: t('unexpectedError')};
    }
}
