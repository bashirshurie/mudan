'use server';

import {bindRegistration} from '../../favorite-flow';
import {destination, saveFlow, type Intent} from '@/features/products/favorite-intent';
import {mutate} from '@/platform/vendure/api';
import {RegisterCustomerAccountMutation} from '@/features/authentication/graphql';
import {redirect} from '@/platform/i18n/navigation';
import {getLocale, getTranslations} from 'next-intl/server';

export async function registerAction(prevState: { error?: string } | undefined, formData: FormData, intent?: Intent) {
    const t = await getTranslations('Errors');
    const emailAddress = formData.get('emailAddress') as string;
    const firstName = formData.get('firstName') as string;
    const lastName = formData.get('lastName') as string;
    const phoneNumber = formData.get('phoneNumber') as string;
    const password = formData.get('password') as string;
    const requested = formData.get('redirectTo');
    const redirectTo = requested === saveFlow ? saveFlow : destination(requested);

    if (!emailAddress || !password) {
        return {error: t('emailPasswordRequired')};
    }


    const result = await mutate(RegisterCustomerAccountMutation, {
        input: {
            emailAddress,
            firstName: firstName || undefined,
            lastName: lastName || undefined,
            phoneNumber: phoneNumber || undefined,
            password,
        }
    }, {languageCode: await getLocale()});

    const registerResult = result.data.registerCustomerAccount;

    if (registerResult.__typename !== 'Success') {
        return {error: t('unexpectedError')};
    }

    await bindRegistration(emailAddress, redirectTo === saveFlow ? intent : undefined);
    // Redirect to verification pending page, preserving redirectTo if present
    const verifyUrl = redirectTo
        ? `/verify-pending?redirectTo=${encodeURIComponent(redirectTo)}`
        : '/verify-pending';

    const locale = await getLocale();
    redirect({href: verifyUrl, locale});

}
