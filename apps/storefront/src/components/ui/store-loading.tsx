'use client';

import {useTranslations} from 'next-intl';

type Layout = 'home' | 'search' | 'collection' | 'product' | 'favorites';
export function StoreLoading({layout}: {layout:Layout}) {
    const t = useTranslations('Common');
    const cards = Array.from({length:layout === 'home' ? 8 : layout === 'favorites' ? 4 : 12}, (_,i) =>
        <div key={i}><span className="frame ghost"/><div className="ghost ghost-line"/><div className="ghost ghost-short"/></div>);
    return <div role="status" aria-busy="true" className="mudan store-loading">
        <span className="sr-only">{t('loading')}</span>
        <div aria-hidden="true">
            {layout === 'home' && <div className="hero ghost"/>}
            {layout === 'product' ? <div className="wrap standalone">
                <div className="detail-grid">
                    <div className="photo ghost ghost-product"/>
                    <div className="spec">
                        <div className="ghost ghost-short"/><div className="ghost ghost-title"/>
                        <div className="ghost ghost-line"/><div className="ghost ghost-line"/>
                        <div className="ghost ghost-short"/><div className="ghost ghost-buttons"/>
                        <div className="ghost ghost-buttons"/>
                    </div>
                </div>
            </div> : layout === 'favorites' ? <div className="favorite-list">{cards}</div> :
                <div className="wrap catalog">
                    {layout === 'search' && <div className="ghost ghost-search"/>}
                    {layout === 'collection' && <div className="ghost collection-image"/>}
                    <div className="bar"><div className="ghost ghost-title"/><div className="ghost ghost-short"/></div>
                    <div className="grid">{cards}</div>
                </div>}
        </div>
    </div>;
}
