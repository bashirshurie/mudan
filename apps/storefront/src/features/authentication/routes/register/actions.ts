'use server';

import {customerSession, privateRegistration} from '../../customer-session';
import {z} from 'zod';
import {digitsOnly} from '@/platform/phone';
import {readBag} from '@/features/cart/data';
import {afterAuth, bindRegistration} from '../../favorite-flow';
import {destination, saveFlow, type Intent} from '@/features/products/favorite-intent';
import {mutate} from '@/platform/vendure/api';
import {DemoCustomer, RegisterCustomerAccountMutation} from '@/features/authentication/graphql';
import {redirect} from '@/platform/i18n/navigation';
import {getLocale, getTranslations} from 'next-intl/server';

export async function registerAction(prevState: { error?: string } | undefined, formData: FormData, intent?: Intent) {
    const t = await getTranslations('Errors');
    const auth = await getTranslations('Auth');
    const emailAddress = String(formData.get('emailAddress') ?? '').trim().toLowerCase();
    const firstName = String(formData.get('firstName') ?? '').trim();
    const lastName = String(formData.get('lastName') ?? '').trim();
    if (!z.email().max(254).safeParse(emailAddress).success) return {error: auth('emailValidation')};
    if (![firstName, lastName].every(name => name.length && name.length <= 60)) return {error: auth('nameRequired')};
    const phoneNumber = formData.get('phoneNumber') as string;
    const password = formData.get('password') as string;
    const requested = formData.get('redirectTo');
    const redirectTo = requested === saveFlow ? saveFlow : destination(requested);

    if (phoneNumber != null && (typeof phoneNumber !== 'string' || !digitsOnly(phoneNumber))) {
        return {error: auth('phoneInvalid')};
    }
    if (typeof password !== 'string' || password.length < 8) return {error: auth('passwordMinLength')};
    if (password.length > 128) return {error: auth('passwordMaxLength')};
    if (formData.get('confirmPassword') !== password) return {error: auth('passwordsMismatch')};
    const input = {emailAddress, firstName, lastName, phoneNumber: phoneNumber || undefined, password};
    try {
        if (await privateRegistration()) {
            const before = await readBag();
            const signup = await mutate(DemoCustomer, {input}, {useAuthToken: true});
            if (!signup.data.createDemoCustomer) return {error: auth('emailUnavailable')};
            const result = await customerSession(emailAddress, password, true);
            if (result.token === undefined) return {error: t(result.error)};
            const saving = redirectTo === saveFlow;
            const notice = await afterAuth(result.token, before, saving ? intent : undefined);
            return {path: saving ? '/favorites' : redirectTo, notice};
        }
        const result = await mutate(RegisterCustomerAccountMutation, {input}, {languageCode: await getLocale()});
        if (result.data.registerCustomerAccount.__typename !== 'Success') return {error: t('unexpectedError')};
    } catch {
        return {error: auth('tryAgain')};
    }
    await bindRegistration(emailAddress, redirectTo === saveFlow ? intent : undefined);
    // Redirect to verification pending page, preserving redirectTo if present
    const verifyUrl = redirectTo
        ? `/verify-pending?redirectTo=${encodeURIComponent(redirectTo)}`
        : '/verify-pending';

    const locale = await getLocale();
    redirect({href: verifyUrl, locale});

}
