import type {MetadataRoute} from 'next';
import {connection} from 'next/server';
import {buildCanonicalUrl} from '@/config/metadata';
import {languages, readPages} from './pages';

export function robots(): MetadataRoute.Robots {
    // No discovery link. The sitemap is an on-device preview only.
    return {rules: {userAgent: '*', disallow: '/'}};
}

export async function sitemap(): Promise<MetadataRoute.Sitemap> {
    // Publication windows and Dashboard edits can change between requests.
    await connection();
    const pages = await readPages();
    return pages.map(page => {
        const translations = languages(page);
        return {
            url: buildCanonicalUrl(page.path),
            alternates: translations ? {languages: translations} : undefined,
            lastModified: page.modified ?? undefined,
        };
    });
}
