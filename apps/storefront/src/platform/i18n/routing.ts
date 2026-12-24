import {defineRouting} from 'next-intl/routing';

export const routing = defineRouting({
    locales: ['en', 'so'],
    defaultLocale: 'en',
    // Only the verified translation pairs in page metadata should advertise alternates.
    alternateLinks: false,
    localeCookie: {maxAge: 31536000},
});

export type Locale = (typeof routing.locales)[number];

export const localeNames: Record<Locale, string> = {
    en: 'English',
    so: 'Af-Soomaali',
};
