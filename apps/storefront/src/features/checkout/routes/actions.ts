'use server';

import {mutate} from '@/platform/vendure/api';
import {PlaceDemoOrder, QuoteDelivery} from '../graphql';

export async function submitDemo(input: {
    orderId: string; method: string; scenario: string; shipping: string; street: string;
    firstName: string; lastName: string; email: string; review: string;
}) {
    try {
        const {data} = await mutate(PlaceDemoOrder, {input}, {useAuthToken: true});
        // The client navigates to a fresh receipt on success or refreshes the bag on failure.
        return data.placeDemoOrder;
    } catch {
        return {status: 'error', code: null};
    }
}

export async function quoteDelivery(id: string) {
    const {data} = await mutate(QuoteDelivery, {id}, {useAuthToken: true});
    const order = data.setOrderShippingMethod;
    return order.__typename === 'Order' ? order : null;
}
