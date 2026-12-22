import {Receipt} from '../receipt';

export async function OrderConfirmation({paramsPromise}: {paramsPromise: Promise<{code: string}>}) {
    return <Receipt code={(await paramsPromise).code}/>;
}
