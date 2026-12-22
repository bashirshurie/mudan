'use server';

import {getLocale, getTranslations} from 'next-intl/server';
import {AddToCartMutation} from '@/features/cart/graphql';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {mutate} from '@/platform/vendure/api';
import {setAuthToken} from '@/platform/vendure/auth-token';

export async function addToCart(variantId: string, quantity = 1) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return {success: false, error: 'Invalid quantity.'};
    const locale = await getLocale();
    const currencyCode = await getActiveCurrencyCode();
    const t = await getTranslations({locale, namespace: 'Errors'});

    try {
        const result = await mutate(
            AddToCartMutation,
            {variantId, quantity},
            {useAuthToken: true, currencyCode, fetch: {cache: 'no-store'}},
        );

        if (result.token) await setAuthToken(result.token);

        if (result.data.addItemToOrder.__typename === 'Order') {
            return {success: true, order: result.data.addItemToOrder};
        }
        return {success: false, error: (await getTranslations('Demo'))('stockLimit')};
    } catch {
        return {success: false, error: t('failedAddToCart')};
    }
}
