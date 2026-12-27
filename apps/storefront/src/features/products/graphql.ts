import {graphql} from '@/platform/vendure/graphql';

export const GetProductDetailQuery = graphql(`
    query GetProductDetail($slug: String!) {
        product(slug: $slug) {
            id
            name
            description
            customFields { fabric care localFabric localCare localAlt dimensions imageAlt shownColor }
            slug
            featuredAsset { id preview source }
            assets {
                id
                preview
                source
            }
            variants {
                id
                name
                sku
                priceWithTax
                currencyCode
                stockLevel
                featuredAsset { id preview source }
                assets { id preview source }
                options {
                    id
                    code
                    name
                    groupId
                    group {
                        id
                        code
                        name
                    }
                }
            }
            optionGroups {
                id
                code
                name
                options {
                    id
                    code
                    name
                    customFields { swatch }
                }
            }
            collections {
                id
                name
                slug
                parent {
                    id
                }
            }
        }
    }
`);
