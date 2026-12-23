'use server';

import {getTranslations} from 'next-intl/server';
import {mutate} from '@/platform/vendure/api';
import {RemoveFromCartMutation, AdjustCartItemMutation, ApplyPromotionCodeMutation, RemovePromotionCodeMutation} from '../graphql';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {updateTag} from 'next/cache';
import {readBag} from '../data';
import {addToCart} from '@/features/products/add-to-cart';

export async function changeBag(action:
    | {kind: 'add' | 'adjust'; id: string; quantity: number}
    | {kind: 'remove' | 'apply' | 'clear'; id: string}
) {
    const t = await getTranslations('Bag');
    const options = {useAuthToken: true, currencyCode: await getActiveCurrencyCode(), fetch: {cache: 'no-store' as const}};
    if ('quantity' in action && (!Number.isSafeInteger(action.quantity) || action.quantity < 1)) {
        return {error: t('quantityError')};
    }
    let error: string | undefined;
    switch (action.kind) {
        case 'add': {
            const result = await addToCart(action.id, action.quantity);
            error = result.error;
            break;
        }
        case 'adjust': {
            const {data} = await mutate(AdjustCartItemMutation, {lineId: action.id, quantity: action.quantity}, options);
            if (data.adjustOrderLine.__typename !== 'Order') error = t('stock');
            break;
        }
        case 'remove': {
            const {data} = await mutate(RemoveFromCartMutation, {lineId: action.id}, options);
            if (data.removeOrderLine.__typename !== 'Order') error = t('failed');
            break;
        }
        case 'apply': {
            const {data} = await mutate(ApplyPromotionCodeMutation, {couponCode: action.id}, options);
            const applied = data.applyCouponCode;
            if (applied.__typename !== 'Order') {
                error = t(applied.__typename === 'CouponCodeExpiredError' ? 'expired' :
                    applied.__typename === 'CouponCodeLimitError' ? 'limit' : 'invalid');
            } else if (!applied.promotions.some(p => p.couponCode?.toLowerCase() === action.id.toLowerCase())) {
                error = t('ineligible');
            }
            break;
        }
        case 'clear':
            await mutate(RemovePromotionCodeMutation, {couponCode: action.id}, options);
            break;
    }
    updateTag('cart');
    updateTag('active-order');
    // Vendure can fulfill part of an over-stock request. Always reconcile the actual lines.
    return {order: await readBag(), error};
}
