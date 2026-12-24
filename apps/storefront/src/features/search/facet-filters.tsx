'use client';
import {useTranslations} from 'next-intl';

import {useEffect, useRef, useState, useTransition, type ReactNode} from 'react';
import {usePathname, useRouter} from '@/platform/i18n/navigation';
import {Icon, Panel} from '@/components/ui/mudan';
import {choices, matching, prices, type Facet, type Item, type Params} from './search-helpers';
import {sizeOrder} from '@/features/products/options';
import type {Part} from './shopping-data';


type Props = {
    children: ReactNode; facets: Facet[]; params: Params; collection?: string;
    preview: Item[]; page: number; pages: number; count: number; curated: boolean; parts?: Part[];
};

export function FacetFilters({children, facets, params, collection, preview, count, page, pages, curated, parts}: Props) {
    const t = useTranslations('Browse');
    const sorts = [
        ['newest', t('newest'), t('sort')],
        ['price-asc', t('low'), t('lowFirst')],
        ['price-desc', t('high'), t('highFirst')],
        ['name-asc', t('name'), t('az')],
    ];
    const label = (f: Facet) => f.kind === 'price' ? t(f.id) : f.name;
    const active = choices(params, facets);
    const [draft, setDraft] = useState<Facet[] | null>(null);
    const [sorting, setSorting] = useState(false);
    const sortButton = useRef<HTMLButtonElement>(null);
    const [pending, start] = useTransition();
    const router = useRouter();
    const path = usePathname();
    const sort = typeof params.sort === 'string' ? params.sort : '';
    const term = typeof params.q === 'string' ? params.q.trim() : '';
    const options = curated ? [['', t('featured'), t('sort')], ...sorts] : sorts;
    const changed = active.length || sort || term;
    const total = draft ? matching(preview, draft).length : 0;

    useEffect(() => {
        if (!sorting) return;
        function dismiss(e: Event) {
            if (!sortButton.current?.parentElement?.contains(e.target as Node)) setSorting(false);
        }
        document.addEventListener('pointerdown', dismiss);
        document.addEventListener('focusin', dismiss);
        return () => {
            document.removeEventListener('pointerdown', dismiss);
            document.removeEventListener('focusin', dismiss);
        };
    }, [sorting]);

    function navigate(selected: Facet[], order = sort, next = 1, search = term) {
        const url = new URLSearchParams();
        if (search) url.set('q', search);
        for (const f of selected) url.append(f.kind, f.code);
        if (order) url.set('sort', order);
        if (next > 1) url.set('page', String(next));
        setDraft(null);
        setSorting(false);
        start(() => router.push(path + (url.size ? '?' + url : ''), {scroll: false}));
        if (page !== next) document.getElementById('catalog')?.scrollIntoView();
    }

    function toggle(f: Facet) {
        if (!draft) return;
        const multiple = f.kind === 'color' || f.kind === 'size';
        setDraft(draft.some(x => x.id === f.id) ? draft.filter(x => x.id !== f.id)
            : [...draft.filter(x => multiple || x.kind !== f.kind), f]);
    }

    return <>
        <div className="bar">
            {children}
            <div className="bar-tools">
                <button disabled={pending} onClick={() => setDraft(active)}><Icon name="filter"/>{t('filters')}</button>
                <div className="sortbox" onKeyDown={e => {
                    if (e.key === 'Escape') {setSorting(false); sortButton.current?.focus();}
                }}>
                    <button id="sort" disabled={pending} aria-expanded={sorting} onClick={() => setSorting(!sorting)}
                        ref={sortButton}>{options.find(o => o[0] === sort)?.[2] ?? t('sort')}<Icon name="down"/></button>
                    {sorting && <div id="choices">
                        {options.map(([code, label]) => <button key={code}
                            aria-pressed={code === (sort || (curated ? '' : 'newest'))}
                            onClick={() => {sortButton.current?.focus(); navigate(active, code);}}>{label}</button>)}
                    </div>}
                </div>
            </div>
        </div>
        {draft && <Panel title={t('filters')} close={() => setDraft(null)}>
            <div className="padded">
                {['category', 'size', 'color', 'price'].map(kind => {
                    if (collection && kind === 'category') return null;
                    const items = kind === 'price' ? prices : facets.filter(f => f.kind === kind);
                    if (!items.length) return null;
                    if (kind === 'size') items.sort(sizeOrder);
                    return <fieldset key={kind}>
                        <legend>{t(kind)}</legend>
                        <div className="picks">
                            {kind === 'category' && <button aria-pressed={!draft.some(f => f.kind === kind)}
                                onClick={() => setDraft(draft.filter(f => f.kind !== kind))}>{t('all')}</button>}
                            {items.map(f => <button key={f.id} aria-pressed={draft.some(x => x.id === f.id)}
                                onClick={() => toggle(f)}>
                                {f.swatch && <span className="dot" style={{backgroundColor: f.swatch}}/>}{label(f)}
                            </button>)}
                        </div>
                    </fieldset>;
                })}
            </div>
            <div className="bottom">
                <button className="primary full" onClick={() => navigate(draft)} aria-live="polite">
                    {t('show', {count:total})}
                </button>
                <button className="link" onClick={() => setDraft([])}>{t('reset')}</button>
            </div>
        </Panel>}
        <div id="applied">
            {parts?.filter(part => part.key !== 'sort' || !sort).map(part => <button key={part.key} className="tag guide-tag" disabled={pending}
                aria-label={t('remove', {name: part.label})} onClick={() => navigate(active, sort, 1,
                    parts.filter(p => p !== part).map(p => p.query).join(' '))}>
                {part.label}<Icon name="close"/></button>)}
            {active.map(f => <button key={f.id} className="tag" disabled={pending} aria-label={t('remove', {name:label(f)})}
                onClick={() => navigate(active.filter(x => x.id !== f.id))}>{label(f)}<Icon name="close"/></button>)}
            {!!changed && <button className="link" disabled={pending} onClick={() => navigate([], '', 1, '')}>{t('clear')}</button>}
            <span role="status" className={!curated || changed || pending ? 'subtle' : 'sr-only'}>
                {pending ? t('updating') : t('count', {count})}
            </span>
        </div>
        {!count && <div className="empty">
            <Icon name="search"/><h3>{t('none')}</h3>
            <p>{t('try')}</p>
            <button className="primary" disabled={pending} onClick={() => navigate([], '', 1, '')}>{t('reset')}</button>
        </div>}
        {pages > 1 && <div className="row pagination">
            <button disabled={pending || page === 1} onClick={() => navigate(active, sort, page - 1)}>{t('previous')}</button>
            <span>{t('page',{page,pages})}</span>
            <button disabled={pending || page === pages} onClick={() => navigate(active, sort, page + 1)}>{t('next')}</button>
        </div>}
    </>;
}
