import {graphql} from '@/platform/vendure/graphql';

export const FacetsQuery = graphql(`
    query CatalogFacets {
        search(input: {take: 1, groupByProduct: false}) {
            facetValues { facetValue { id code name facet { code } } }
        }
    }
`);

export const VariantSearch = graphql(`
    query CatalogSearch($input: SearchInput!) {
        search(input: $input) {
            totalItems
            items { productVariantId productId facetValueIds }
        }
    }
`);
