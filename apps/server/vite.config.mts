import { vendureDashboardPlugin } from '@vendure/dashboard/vite';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'path';
import { pathToFileURL } from 'url';
import { defineConfig } from 'vite';

// A single build-time switch leaves Vendure's own chrome and the Homepage route intact.
const branded = (process.env.MUDAN_ADMIN_BRANDING ?? 'on') === 'on';
const favicon = resolve(__dirname, '../storefront/public/favicon.svg');

export default defineConfig({
    define: { __MUDAN_ADMIN_BRANDING__: JSON.stringify(branded) },
    base: '/dashboard',
    build: {
        outDir: join(__dirname, 'dist/dashboard'),
    },
    plugins: [
        branded && {
            name: 'mudan-store-icon',
            transformIndexHtml(html) {
                const svg = readFileSync(favicon).toString('base64');
                return {
                    html: html.replace(/<link rel="icon"[^>]*>/g, '')
                        .replace('Vendure Admin Dashboard', 'MUDAN store administration')
                        .replace('<head>', '<head><title>MUDAN</title>'),
                    tags: [{ tag: 'link', attrs: {
                    rel: 'icon', type: 'image/svg+xml', sizes: 'any', href: 'data:image/svg+xml;base64,' + svg,
                }, injectTo: 'head' as const }],
                };
            },
        },
        vendureDashboardPlugin({
            theme: branded ? {
                light: { primary: '#57182b', 'primary-foreground': '#fffefa', ring: '#57182b' },
                dark: { primary: '#f1b9c9', 'primary-foreground': '#35151c', ring: '#f1b9c9' },
            } : undefined,
            // The vendureDashboardPlugin will scan your configuration in order
            // to find any plugins which have dashboard extensions, as well as
            // to introspect the GraphQL schema based on any API extensions
            // and custom fields that are configured.
            vendureConfigPath: pathToFileURL('./src/vendure-config.ts'),
            api: { host: 'http://127.0.0.1', port: 3000 },
            // When you start the Vite server, your Admin API schema will
            // be introspected and the types will be generated in this location.
            // These types can be used in your dashboard extensions to provide
            // type safety when writing queries and mutations.
            gqlOutputPath: './src/gql',
        }),
    ],
    resolve: {
        alias: {
            // This allows all plugins to reference a shared set of
            // GraphQL types.
            '@/gql': resolve(__dirname, './src/gql/graphql.ts'),
        },
    },
});
