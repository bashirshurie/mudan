import {graphql} from '@/platform/vendure/graphql';

export const FacetsQuery = graphql(`
    query CatalogFacets {
        search(input: {take: 1, groupByProduct: false}) {
            facetValues { facetValue { id code name facet { code } } }
        }
    }
`);

export const CatalogQuery = graphql(`
    query CatalogPage($input: JSON!) {
        catalogPage(input: $input)
    }
`);
