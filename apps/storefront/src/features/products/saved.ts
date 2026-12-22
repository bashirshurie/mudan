'use server';

import {getActiveCustomer} from '@/features/account/customer';
import {getAuthToken} from '@/platform/vendure/auth-token';
import {loadCards} from './card-data';
import {favoriteRows} from './favorite-data';
import type {Selection} from './favorite-intent';

export async function favorites(details: boolean, action?: Selection & {remove?: boolean}) {
    try {
        if (!(await getAuthToken()) || !(await getActiveCustomer())) return {status: 'guest'} as const;
        const rows = await favoriteRows(action);
        const cards = details && rows.length ? await loadCards(rows.map(row => row.productId)) : [];
        return {status: 'ready' as const, rows, cards, details};
    } catch {
        return {status: 'error' as const};
    }
}
