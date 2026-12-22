'use server';

import {getLocale} from 'next-intl/server';
import {bindRegistration} from './favorite-flow';
import {revalidatePath} from 'next/cache';
import {removeAuthToken} from '@/platform/vendure/auth-token';
import {mutate} from '@/platform/vendure/api';
import {LogoutMutation} from './graphql';

export async function logoutAction() {
    await mutate(LogoutMutation, undefined, {useAuthToken: true}).catch(() => undefined);
    await bindRegistration('');
    await removeAuthToken();

    const locale = await getLocale();
    revalidatePath('/', 'layout');
    return '/' + locale;
}
