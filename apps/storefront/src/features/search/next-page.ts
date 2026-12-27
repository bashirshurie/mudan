'use server';

import {catalogData} from './catalog';
import type {Params} from './search-helpers';

export async function nextPage(params: Params, collection?: string, ids?: string[]) {
    const result = await catalogData({heading: '', params, ids,
        collection: collection ? {slug: collection, description: ''} : undefined});
    return result.page === Number(params.page) ? result.results : [];
}
