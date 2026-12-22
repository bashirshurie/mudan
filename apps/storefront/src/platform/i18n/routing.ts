import {defineRouting} from 'next-intl/routing';

export const routing = defineRouting({
    locales: ['en', 'so'],
    defaultLocale: 'en',
    localeCookie: {maxAge: 31536000},
});

export type Locale = (typeof routing.locales)[number];

export const localeNames: Record<Locale, string> = {
    en: 'English',
    so: 'Af-Soomaali',
};
