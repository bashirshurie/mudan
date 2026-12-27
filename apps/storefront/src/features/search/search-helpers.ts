export type Params = Record<string, string | string[] | undefined>;
export type Facet = {id: string; code: string; name: string; kind: string; swatch?: string | null};
export type Item = {id: string; name: string; createdAt: string; variants: {
    id: string; priceWithTax: number; facetIds: string[];
}[]};

export const prices: Facet[] = [
    {id: 'under', code: 'under-30', name: 'Under $30', kind: 'price'},
    {id: 'middle', code: '30-60', name: '$30 – $60', kind: 'price'},
    {id: 'over', code: 'over-60', name: 'Over $60', kind: 'price'},
];

export function choices(params: Params, facets: Facet[]) {
    const values = (key: string) => [params[key] ?? []].flat();
    return [...facets, ...prices].filter(f =>
        values(f.kind).includes(f.code) || (f.kind !== 'price' && values('facets').includes(f.id)));
}

export function groups(selected: Facet[]) {
    const byKind = new Map<string, string[]>();
    for (const f of selected) byKind.set(f.kind, [...(byKind.get(f.kind) ?? []), f.id]);
    return byKind;
}

// Retained as a reference for the original grouping and pagination regression suite.
// Production pages use Vendure catalogPage and never materialize this list.
export function buildSearchInput(params: Params, selected: Facet[], collectionSlug?: string) {
    const filters = groups(selected);
    filters.delete('price');
    return {
        term: typeof params.q === 'string' ? params.q.trim() : undefined,
        collectionSlug,
        skip: 0,
        take: 100,
        groupByProduct: false,
        facetValueFilters: [...filters.values()].map(ids => ids.length === 1 ? {and: ids[0]} : {or: ids}),
    };
}

export function matching<T extends Item>(items: T[], selected: Facet[], hits?: Set<string>) {
    const filters = groups(selected);
    return items.flatMap(item => {
        const variants = item.variants.filter(v => {
            if (hits && !hits.has(v.id)) return false;
            for (const [kind, ids] of filters) {
                if (kind === 'price') {
                    const band = v.priceWithTax < 3000 ? 'under' : v.priceWithTax > 6000 ? 'over' : 'middle';
                    if (!ids.includes(band)) return false;
                } else if (!ids.some(id => v.facetIds.includes(id))) return false;
            }
            return true;
        });
        return variants.length ? [{...item, variants}] : [];
    });
}

export function paginate<T extends Item>(items: T[], params: Params, curated = false) {
    const price = (item: Item) => Math.min(...item.variants.map(v => v.priceWithTax));
    const sorted = [...items];
    switch (params.sort) {
        case 'price-asc': sorted.sort((a, b) => price(a) - price(b)); break;
        case 'price-desc': sorted.sort((a, b) => price(b) - price(a)); break;
        case 'name-asc': sorted.sort((a, b) => a.name.localeCompare(b.name)); break;
        case 'name-desc': sorted.sort((a, b) => b.name.localeCompare(a.name)); break;
        default: if (!curated || params.sort === 'newest') sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const pages = Math.max(1, Math.ceil(sorted.length / 12));
    const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page) || 1)));
    return {page, pages, results: sorted.slice((page - 1) * 12, page * 12)};
}
