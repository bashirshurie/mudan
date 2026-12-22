import {graphql, type ResultOf} from '@/platform/vendure/graphql';
import {query} from '@/platform/vendure/api';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {getLocale} from 'next-intl/server';

const CardsQuery = graphql(`
    query CatalogCards($ids: [String!]!) {
        products(options: {take: 100, sort: {id: ASC}, filter: {id: {in: $ids}}}) {
            items {
                id slug name createdAt
                customFields { imageAlt localAlt shownColor }
                featuredAsset { preview }
                optionGroups {
                    code options { id code name customFields { swatch } }
                }
                variants {
                    id stockLevel priceWithTax currencyCode
                    options { id }
                    featuredAsset { preview }
                }
            }
        }
    }
`);

export type CardData = ResultOf<typeof CardsQuery>['products']['items'][number];

export async function loadCards(ids: string[]) {
    const options = {languageCode: await getLocale(), currencyCode: await getActiveCurrencyCode(),
        fetch: {cache: 'no-store' as const}};
    const items: CardData[] = [];
    const unique = [...new Set(ids)];
    for (let start = 0; start < unique.length; start += 100) {
        const {data} = await query(CardsQuery, {ids: unique.slice(start, start + 100)}, options);
        items.push(...data.products.items);
    }
    const byId = new Map(items.map(item => [item.id, item]));
    return unique.flatMap(id => byId.get(id) ?? []);
}
