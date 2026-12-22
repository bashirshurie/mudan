import {getLocale} from 'next-intl/server';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {query} from '@/platform/vendure/api';
import {getAuthToken} from '@/platform/vendure/auth-token';
import {GetActiveOrderQuery} from './graphql';

export async function readBag() {
    const token = await getAuthToken();
    if (!token) return null;
    const {data} = await query(GetActiveOrderQuery, {}, {
        token, languageCode: await getLocale(), currencyCode: await getActiveCurrencyCode(),
        fetch: {cache: 'no-store'},
    });
    return data.activeOrder;
}
export type Order = Awaited<ReturnType<typeof readBag>>;
