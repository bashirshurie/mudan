import {getLocale, getTranslations} from 'next-intl/server';
import {query} from '@/platform/vendure/api';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';
import {loadCards} from '@/features/products/card-data';
import {groupKey, optionOrder} from '@/features/products/options';
import {CatalogGrid} from './catalog-grid';
import {Photo, Retry} from '@/components/ui/mudan';
import {truncateDescription} from '@/config/metadata';
import {CatalogQuery, FacetsQuery} from './graphql';
import {choices, groups, type Facet, type Params} from './search-helpers';
import {FacetFilters} from './facet-filters';
import {guideData, type Part} from './shopping-data';
import {IntelligentSearch} from './assistant';

type CatalogProps = {
    heading: string;
    params: Params;
    ids?: string[];
    collection?: {slug: string; description: string; featuredAsset?: {preview: string} | null};
};

export async function catalogData({params, collection, ids}: CatalogProps) {
    const term = !collection && !ids ? [params.q ?? ''].flat().find(q => q.trim())?.trim() ?? '' : '';
    const options = {languageCode: await getLocale(), currencyCode: await getActiveCurrencyCode(),
        fetch: {cache: 'no-store' as const}};
    const {data: {search: {facetValues}}} = await query(FacetsQuery, undefined, options);
    const facets: Facet[] = facetValues.flatMap(({facetValue: v}) => {
        const kind = v.facet.code.replace(/^mudan-/, '');
        return ['category', 'color', 'size'].includes(kind) ? [{kind, id: v.id, name: v.name, code: v.code}] : [];
    }).sort(optionOrder);
    const selected = choices(params, facets);
    const filter = groups(selected);
    const prices = filter.get('price') ?? [];
    filter.delete('price');
    const sort = typeof params.sort === 'string' && /^(price-asc|price-desc|name-asc|name-desc|newest)$/.test(params.sort)
        ? params.sort : '';
    const pageSize = Number(ids ? process.env.MUDAN_FEATURED_COUNT : process.env.MUDAN_PAGE_SIZE);
    const take = Number.isInteger(pageSize) && pageSize > 0 && pageSize <= 24 ? pageSize : ids ? 8 : 12;
    const input = {text: term, collection: collection?.slug, ids, facets: [...filter.values()], prices,
        page: Math.max(1, Math.min(1000000, Math.floor(Number(params.page) || 1))), sort, take};
    const {data: {catalogPage}} = await query(CatalogQuery, {input}, options);
    const {items, count, page, pages, parts} = catalogPage as {
        items: {id: string; variants: string[]}[]; count: number; page: number; pages: number; parts: Part[];
    };
    const products = await loadCards(items.map(item => item.id));
    const swatches = new Map(products.flatMap(p => p.optionGroups
        .filter(g => groupKey(g.code) === 'color')
        .flatMap(g => g.options.map(o => [o.code, o.customFields?.swatch] as const))));
    const choicesForDrawer = facets.map(f => f.kind === 'color' ? {...f, swatch: swatches.get(f.code)} : f);
    const matched = new Set(items.flatMap(item => item.variants));
    const results = products.map(p => ({...p, variants: p.variants.filter(v => matched.has(v.id))}));
    if (results.length !== items.length || results.some(item => !item.variants.length)) throw Error('Catalog changed');
    return {results, page, pages, count, facets: choicesForDrawer, parts};
}

export async function Catalog(props: CatalogProps) {
    const {heading, collection, ids, params} = props;
    const [guide, result] = await Promise.all([
        collection || ids ? null : guideData().catch(() => null), catalogData(props).catch(() => null),
    ]);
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
            <CatalogGrid collection={collection?.slug} ids={ids} count={count} products={results} page={filters.page} pages={filters.pages} params={params}
                key={JSON.stringify({...params, page: undefined})}/>
        </Container>
    </div>;
}
