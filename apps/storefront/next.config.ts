import {NextConfig} from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/site/i18n/request.ts');

const nextConfig: NextConfig = {
    // Preserve the storefront's repository-owned AGENTS.md during local development.
    agentRules: false,
    cacheComponents: true,
    // Keep the local course demonstration inspectable in raw HTML, even without JavaScript.
    htmlLimitedBots: /.*/,
    // Keep storefront images on the current browser origin. The upstream is fixed.
    async rewrites() {
        return [{source: '/assets/:path*', destination: 'http://127.0.0.1:3000/assets/:path*'}];
    },
    async headers() {
        return [{
            source: '/:path*',
            headers: [{key: 'X-Robots-Tag', value: 'noindex, nofollow'}],
        }];
    },
    experimental: {cpus: 2},
    images: {
        // This is necessary to display images from your local Vendure instance
        dangerouslyAllowLocalIP: true,
        remotePatterns: [
            {protocol: 'http', hostname: 'localhost', port: '3000', pathname: '/assets/**'},
            {
                protocol: 'http',
                hostname: '127.0.0.1',
                port: '3000',
                pathname: '/assets/**',
            }
        ],
    }
};

export default withNextIntl(nextConfig);
