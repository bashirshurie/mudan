import 'server-only';
import {graphql} from '@/platform/vendure/graphql';
import {mutate, query} from '@/platform/vendure/api';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import type {Selection} from './favorite-intent';

const list = graphql(`query MyFavorites { myFavorites { productId variantId } }`);
const save = graphql(`mutation SaveFavorite($productId: ID!, $variantId: ID) {
    addFavorite(productId: $productId, variantId: $variantId) { productId variantId }
}`);
const remove = graphql(`mutation RemoveFavorite($productId: ID!) {
    removeFavorite(productId: $productId) { productId variantId }
}`);

export async function favoriteRows(action?: Selection & {remove?: boolean}, token?: string) {
    const options = {useAuthToken: true, token, currencyCode: await getActiveCurrencyCode()};
    if (!action) return (await query(list, undefined, options)).data.myFavorites;
    const {productId, variantId} = action;
    if (action.remove) return (await mutate(remove, {productId}, options)).data.removeFavorite;
    return (await mutate(save, {productId, variantId}, options)).data.addFavorite;
}
