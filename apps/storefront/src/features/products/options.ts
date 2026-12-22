// Phase 01 groups use plain codes. Phase 02 also has product-scoped group codes.
export function groupKey(code: string) {
    if (code === 'color' || code.endsWith('-color')) return 'color';
    if (code === 'size' || code.endsWith('-size')) return 'size';
    return code;
}

// Vendure may return shared options in different orders for list and detail reads.
// Numeric option IDs preserve creation order in this catalog.
export function optionOrder(a: {id: string}, b: {id: string}) {
    return a.id.localeCompare(b.id, 'en', {numeric: true});
}

const sizes = ['xs', 's', 'm', 'l', 'xl', 'xxl', 'one-size'];
export function sizeOrder(a: {code: string}, b: {code: string}) {
    return sizes.indexOf(a.code) - sizes.indexOf(b.code);
}

export function inStock(variant: {stockLevel: string}) {
    return variant.stockLevel === 'IN_STOCK' || variant.stockLevel === 'LOW_STOCK';
}

type Option = {id: string; code: string; name: string};
type Group = {code: string; options: Option[]};

export function selectOptions<T extends {options: {id: string}[]}>(
    groups: Group[], variants: T[], params: Pick<URLSearchParams, 'getAll'>
) {
    const selected = new Map<string, Option>();
    let valid = true;
    for (const group of groups) {
        const key = groupKey(group.code);
        const values = params.getAll(key);
        if (group.code !== key) values.push(...params.getAll(group.code));
        const option = values.length ? group.options.find(o => o.code === values[0])
            : key === 'size' ? group.options.find(o => o.code === 'one-size') : group.options[0];
        if (values.length > 1 || (values.length && !option)) valid = false;
        if (option) selected.set(key, option);
    }
    const variant = valid && groups.length === selected.size ? variants.find(v =>
        [...selected.values()].every(o => v.options.some(x => x.id === o.id))
    ) : undefined;
    return {selected, valid, variant};
}