import {getRouteLocale} from '@/platform/i18n/server';
import {getTranslations} from 'next-intl/server';
import {query} from '@/platform/vendure/api';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {loadCards} from '@/features/products/card-data';
import {groupKey, optionOrder} from '@/features/products/options';
import {ProductGrid} from '@/features/products/product-grid';
import {Photo, Retry} from '@/components/ui/mudan';
import {truncateDescription} from '@/config/metadata';
import {VariantSearch, FacetsQuery} from './graphql';
import {buildSearchInput, choices, matching, paginate, type Facet, type Params} from './search-helpers';
import {FacetFilters} from './facet-filters';
import {guideData, matchData} from './shopping-data';
import {IntelligentSearch} from './assistant';

type CatalogProps = {
    heading: string;
    params: Params;
    ids?: string[];
    collection?: {slug: string; description: string; featuredAsset?: {preview: string} | null};
};

async function data({params, collection, ids}: CatalogProps) {
    const term = !collection && !ids && typeof params.q === 'string' ? params.q.trim() : '';
    const smart = term ? await matchData(term).catch(() => null) : null;
    const recognized = smart && new Set(smart.ids);
    const options = {languageCode: await getRouteLocale(), currencyCode: await getActiveCurrencyCode(),
        fetch: {cache: 'no-store' as const}};
    async function search(selected: Facet[]) {
        const input = buildSearchInput(smart ? {...params, q: undefined} : params, selected, collection?.slug);
        const rows = new Map<string, {productId: string; facetValueIds: string[]}>();
        for (;;) {
            const {data: {search}} = await query(VariantSearch, {input}, options);
            for (const hit of search.items) {
                if (!recognized || recognized.has(hit.productVariantId)) rows.set(hit.productVariantId, hit);
            }
            input.skip += search.items.length;
            if (!search.items.length || input.skip >= search.totalItems) return rows;
        }
    }

    const [all, {data: {search: {facetValues}}}] = await Promise.all([search([]), query(FacetsQuery, undefined, options)]);
    const facets: Facet[] = facetValues.flatMap(({facetValue: v}) => {
        const kind = v.facet.code.replace(/^mudan-/, '');
        return ['category', 'color', 'size'].includes(kind) ? [{kind, id: v.id, name: v.name, code: v.code}] : [];
    }).sort(optionOrder);
    const selected = choices(params, facets);
    const [products, hits] = await Promise.all([
        loadCards(ids ?? (smart ? smart.ids.flatMap(id => all.get(id)?.productId ?? []) : [...all.values()].map(v => v.productId))),
        selected.some(f => f.kind !== 'price') ? search(selected) : all,
    ]);
    const swatches = new Map(products.flatMap(p => p.optionGroups
        .filter(g => groupKey(g.code) === 'color')
        .flatMap(g => g.options.map(o => [o.code, o.customFields?.swatch] as const))));
    const choicesForDrawer = facets.map(f => f.kind === 'color' ? {...f, swatch: swatches.get(f.code)} : f);
    const items = products.map(p => ({...p, variants: p.variants.flatMap(v => {
        const row = all.get(v.id);
        return row ? [{...v, facetIds: row.facetValueIds}] : [];
    })}));
    const matches = matching(items, selected, new Set(hits.keys()));
    const {results, page, pages} = paginate(matches, {...params, sort: params.sort ?? smart?.sort}, !!ids || !!smart);
    const preview = items.map(({id, name, createdAt, variants}) => ({id, name, createdAt,
        variants: variants.map(({id, priceWithTax, facetIds}) => ({id, priceWithTax, facetIds}))}));
    return {results, page, pages, preview, facets: choicesForDrawer, count: matches.length, parts: smart?.parts};
}

export async function Catalog(props: CatalogProps) {
    const {heading, collection, ids, params} = props;
    const guide = collection || ids ? null : await guideData().catch(() => null);
    const result = await data(props).catch(() => null);
    if (!result) return <Retry/>;
    const {results, count, ...filters} = result;
    const title = filters.parts?.length ? (await getTranslations('Assistant'))('matches') : heading;
    const Heading = ids ? 'h2' : 'h1';
    const Container = ids ? 'section' : 'main';
    return <div className="mudan">
        <Container className="wrap catalog" id="catalog">
            {guide?.search && <IntelligentSearch external={guide.external}/>}
            {collection?.featuredAsset && <Photo src={collection.featuredAsset.preview} alt={heading} className="collection-image"/>}
            <FacetFilters {...filters} params={params} collection={collection?.slug} curated={!!ids} count={count}>
                <Heading>{title}</Heading>
            </FacetFilters>
            {collection?.description && <p className="description">{truncateDescription(collection.description, Infinity)}</p>}
            <ProductGrid products={results}/>
        </Container>
    </div>;
}
