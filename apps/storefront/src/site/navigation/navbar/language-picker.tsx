'use client';

import {useLocale, useTranslations} from 'next-intl';
import {routing, localeNames, type Locale} from '@/platform/i18n/routing';

export function LanguagePicker({full = false}: {full?: boolean}) {
    const locale = useLocale() as Locale;
    const t = useTranslations('Navigation');
    return <label className={full ? 'language expanded' : 'language'}>
        <span aria-hidden="true">{full ? localeNames[locale] : locale.toUpperCase()} ⌄</span>
        <select value={locale} aria-label={t('switchLanguage')} title={localeNames[locale]}
            onChange={e => {
                const url = new URL(window.location.href);
                url.pathname = url.pathname.replace(/^\/(en|so)(?=\/|$)/, '/' + e.target.value);
                window.location.assign(url);
            }}>
            {routing.locales.map(code => <option key={code} lang={code} value={code}>{localeNames[code]}</option>)}
        </select>
    </label>;
}
