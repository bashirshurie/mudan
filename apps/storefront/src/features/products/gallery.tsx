'use client';

import {useRef, useState, type ReactNode} from 'react';
import {useTranslations} from 'next-intl';
import {ZoomIn, X} from 'lucide-react';
import {Photo} from '@/components/ui/mudan';
import type {ProductDetail} from './product-options';

type Variant = ProductDetail['variants'][number];

export function productImages(product: ProductDetail, variant?: Variant, colorId?: string) {
    const candidates = colorId ? product.variants.filter(v => v.options.some(o => o.id === colorId)) : [];
    const linked = [variant, ...candidates].flatMap(v => v ? [...v.assets, v.featuredAsset] : []);
    const hasColor = linked.some(Boolean);
    const ordered = hasColor ? linked : [...product.assets, product.featuredAsset];
    const unique = new Map(ordered.flatMap(asset => asset ? [[asset.id, asset] as const] : []));
    return {hasColor, images:[...unique.values()].slice(0,3)};
}

export function Gallery({images, alt, shown, children}: {
    images: ReturnType<typeof productImages>['images']; alt: string; shown?: string | null; children: ReactNode;
}) {
    const t = useTranslations('Detail');
    const close = useTranslations('Controls');
    const [index, select] = useState(0);
    const [zoom, enlarge] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    const touch = useRef<{x:number; y:number} | null>(null);
    const image = images[index];
    const label = (i:number) => t('view', {name:alt, number:i+1, total:images.length});
    function move(amount:number) {
        if (images.length > 1) select((index + amount + images.length) % images.length);
    }
    return <div className="photo" role="group" aria-label={t('photo')}
        onKeyDown={e => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                move(e.key === 'ArrowRight' ? 1 : -1);
            }
        }}>
        <button type="button" className="gallery-main" aria-label={t('zoom')} disabled={!image}
            onClick={() => {enlarge(true); dialog.current?.showModal();}}
            onTouchStart={e => {
                const first = e.touches[0];
                touch.current = e.touches.length === 1 ? {x:first.clientX,y:first.clientY} : null;
            }}
            onTouchEnd={e => {
                const start = touch.current;
                touch.current = null;
                if (!start) return;
                const dx = e.changedTouches[0].clientX-start.x;
                const dy = e.changedTouches[0].clientY-start.y;
                if (Math.abs(dx) > Math.max(42,Math.abs(dy)*1.5)) move(dx < 0 ? 1 : -1);
            }}>
            <Photo src={image?.preview} alt={image ? label(index) : alt} eager/>
            {image && <ZoomIn size={22} aria-hidden/>}
        </button>
        {children}
        {shown && <p className="caption" id="shown">{t('shown',{color:shown})}</p>}
        {images.length > 1 && <div className="gallery-thumbs">
            {images.map((asset,i) => <button key={asset.id} type="button" aria-label={label(i)}
                aria-pressed={index === i} onClick={() => select(i)}>
                <Photo src={asset.preview} alt=""/>
            </button>)}
            <span className="sr-only" role="status">{label(index)}</span>
        </div>}
        <dialog ref={dialog} className="gallery-zoom" aria-label={t('zoom')} onClose={() => enlarge(false)}>
            <button type="button" aria-label={close('close')} onClick={() => dialog.current?.close()}><X/></button>
            {zoom && image && <Photo src={image.source || image.preview} alt={label(index)} eager/>}
        </dialog>
    </div>;
}
