'use client';

import {useLocale} from 'next-intl';
import {toIntlLocale} from '@/platform/i18n/locale-utils';

interface PriceProps {
    value: number;
    currencyCode?: string;
}

export function Price({value, currencyCode = 'USD'}: PriceProps) {
    const locale = useLocale();
    // Keep USD identical across server and browser ICU datasets.
    const intlLocale = currencyCode === 'USD' ? 'en-US' : toIntlLocale(locale);
    return (
        <span className="money">
            {new Intl.NumberFormat(intlLocale, {
                style: 'currency',
                currency: currencyCode,
            }).format(value / 100)}
        </span>
    );
}
