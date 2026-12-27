'use client';

import {useRef, useState, useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {useSearchParams} from 'next/navigation';
import {Link, usePathname} from '@/platform/i18n/navigation';
import {ProductGrid} from '@/features/products/product-grid';
import type {CardData} from '@/features/products/card-data';
import {nextPage} from './next-page';
import type {Params} from './search-helpers';

type Props = {
    products: CardData[]; page: number; pages: number; params: Params;
    collection?: string; ids?: string[]; count: number;
};

export function CatalogGrid({products, page, pages, params, collection, ids, count}: Props) {
    const t = useTranslations('Browse');
    const path = usePathname();
    const search = useSearchParams();
    const [extra, setExtra] = useState<Record<number, CardData[]>>({});
    const element = useRef<HTMLDivElement>(null);
    const [pending, start] = useTransition();
    const [failed, fail] = useState(false);
    const requested = Number(search.get('page'));
    const current = extra[requested] ? requested : page;
    const all = [products, ...Object.entries(extra).filter(([n]) => Number(n) <= current).map(([, batch]) => batch)];
    const visible = [...new Map(all.flat().map(p => [p.id,p])).values()];
    function suffix(n: number) {
        const query = new URLSearchParams(search);
        if (n === 1) query.delete('page');
        else query.set('page', String(n));
        return query.size ? '?' + query : '';
    }
    function more() {
        const here = location.href;
        start(async () => {
            fail(false);
            const next = current + 1;
            try {
                const batch = extra[next] ?? await nextPage({...params,page:String(next)}, collection, ids);
                if (here !== location.href || !element.current?.getClientRects().length) return;
                if (!batch?.length || batch.some(item => visible.some(p => p.id === item.id))) throw Error();
                setExtra(previous => ({...previous, [next]: batch}));
                // Next tracks native History API updates. Keep mounted cards and scroll on back/forward.
                window.history.pushState(null, '', location.pathname + suffix(next));
                requestAnimationFrame(() => {
                    element.current?.closest('#catalog')?.querySelectorAll<HTMLElement>('.grid .product')[visible.length]?.focus({preventScroll:true});
                });
            } catch { fail(true); }
        });
    }
    return <>
        {page > 1 && <Link className="link" prefetch={false} href={path + suffix(page - 1)}>{t('previous')}</Link>}
        <ProductGrid products={visible}/>
        {pages > 1 && <div ref={element} className="pagination" aria-busy={pending}>
            <p role="status">{t('visible', {shown:visible.length,total:count})}</p>
            {failed && <p role="alert">{t('loadError')}</p>}
            {current < pages && <button className="primary" disabled={pending} onClick={more}>
                {pending ? t('updating') : t('more')}
            </button>}
        </div>}
    </>;
}
