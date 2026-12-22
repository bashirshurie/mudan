import {graphql} from '@/platform/vendure/graphql';

export const GetTopCollectionsQuery = graphql(`
    query GetTopCollections {
        collections(options: {topLevelOnly: true, take: 100, sort: {position: ASC}}) {
            items { id name slug }
        }
    }
`);

export const CollectionQuery = graphql(`
    query Collection($slug: String!) {
        collection(slug: $slug) { id name slug description featuredAsset { preview } }
    }
`);
