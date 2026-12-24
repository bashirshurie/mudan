import {buildCanonicalUrl} from '@/config/metadata';
import {pageFor} from './pages';
import {serializeGraph} from './schema';

type Props = {
    route: string;
    product?: Record<string, unknown>;
};

export async function StructuredData({route, product}: Props) {
    const page = await pageFor(route);
    if (!page) return null;
    const {path, name, brand, description} = page;
    const locale = path.split('/')[1];
    const url = buildCanonicalUrl(path);
    const home = buildCanonicalUrl('/' + locale);
    const organization = {'@id': buildCanonicalUrl('/#organization')};
    const website = {'@id': home + '#website'};
    const graph = route ? [
        product ? {'@type': 'Product', name, url, ...product} : {
            '@type': route.startsWith('/collection/') ? 'CollectionPage' : 'WebPage',
            name, url, description, inLanguage: locale, isPartOf: website,
        },
        {
            '@type': 'BreadcrumbList',
            itemListElement: [
                {'@type': 'ListItem', position: 1, name: brand, item: home},
                {'@type': 'ListItem', position: 2, name, item: url},
            ],
        },
    ] : [
        {'@type': 'Organization', ...organization, name: brand, url: buildCanonicalUrl('/')},
        {'@type': 'WebSite', ...website, name: brand, url, inLanguage: locale, publisher: organization},
    ];
    return <script type="application/ld+json" dangerouslySetInnerHTML={{__html: serializeGraph(graph)}}/>;
}
