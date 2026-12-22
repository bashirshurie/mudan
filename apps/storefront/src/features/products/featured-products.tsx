import {Catalog} from '@/features/search/catalog';
import type {Params} from '@/features/search/search-helpers';

export function FeaturedProducts({ids, heading, params}: {ids: string[]; heading: string; params: Params}) {
    return <Catalog ids={ids} heading={heading} params={params}/>;
}
