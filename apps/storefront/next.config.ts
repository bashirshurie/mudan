import {NextConfig} from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/site/i18n/request.ts');

const nextConfig: NextConfig = {
    // Preserve the storefront's repository-owned AGENTS.md during local development.
    agentRules: false,
    cacheComponents: true,
    experimental: {cpus: 2},
    images: {
        // This is necessary to display images from your local Vendure instance
        dangerouslyAllowLocalIP: true,
        remotePatterns: [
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
