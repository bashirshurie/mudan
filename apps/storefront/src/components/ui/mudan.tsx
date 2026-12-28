'use client';
import {useTranslations} from 'next-intl';

import Image from 'next/image';
import {localAsset} from '@/platform/vendure/asset';
import {useId, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import paths from './icon-paths.json';

export function Icon({name}: {name: keyof typeof paths}) {
    return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={paths[name]}/></svg>;
}

export function Panel({title, children, close, detail = false}: {
    title: string;
    children: ReactNode;
    close: () => void;
    detail?: boolean;
}) {
    const t = useTranslations('Controls');
    const ref = useRef<HTMLDialogElement>(null);
    const id = useId();
    const outside = useRef(false);
    useLayoutEffect(() => {
        const dialog = ref.current!;
        const trigger = document.activeElement;
        dialog.showModal();
        return () => {
            dialog.close();
            if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll: true});
        };
    }, []);
    return <div className="mudan">
        <dialog ref={ref} className={detail ? 'detail' : 'drawer'} aria-labelledby={id}
            onCancel={e => {e.stopPropagation(); e.preventDefault(); close();}}
            onPointerDown={e => {outside.current = e.target === e.currentTarget;}}
            onClick={e => {
                if (outside.current && e.target === e.currentTarget) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) close();
                }
            }}
            onKeyDown={event => {
                if (event.key !== 'Tab') return;
                event.stopPropagation();
                const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
                    'a[href],button:enabled,input:enabled,select:enabled,summary,[tabindex="0"]'
                )).filter(node => node.getClientRects().length);
                const first = nodes[0], last = nodes.at(-1);
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first?.focus();
                }
            }}>
            <div className="panel-head">
                <h2 className={detail ? 'sr-only' : ''} id={id}>{title}</h2>
                <button type="button" className="iconbtn close" aria-label={t('close')} onClick={close}><Icon name="close"/></button>
            </div>
            {children}
        </dialog>
    </div>;
}

export function Photo({src, alt, className, eager}: {eager?: boolean; src?: string | null; alt: string; className?: string}) {
    const t = useTranslations('Controls');
    const [broken, setBroken] = useState('');
    if (!src || broken === src) return <span className="missing" role="img" aria-label={alt}>{t('missing')}</span>;
    return <Image src={localAsset(src)} loading={eager ? 'eager' : 'lazy'} unoptimized width={557} height={697} alt={alt} className={className}
        onError={() => setBroken(src)}/>;
}

export function Quantity({value, change, disabled}: {
    value: number; change: (value: number) => void; disabled?: boolean;
}) {
    const t = useTranslations('Controls');
    return <span className="qty">
        <button type="button" aria-label={t('decrease')} disabled={disabled || value <= 1}
            onClick={() => change(value - 1)}><Icon name="minus"/></button>
        <output aria-label={t('quantity')}>{value}</output>
        <button type="button" aria-label={t('increase')} disabled={disabled}
            onClick={() => change(value + 1)}><Icon name="plus"/></button>
    </span>;
}

export function Retry({message}: {message?: string}) {
    const t = useTranslations('Controls');
    return <div className="mudan"><div className="empty" role="alert">
        <p>{message ?? t('failure')}</p><button className="primary" onClick={() => location.reload()}>{t('retry')}</button>
    </div></div>;
}
