import { PrivateRegistrationPlugin, PrivateCustomerStrategy, privateSettings } from './plugins/demo/registration.plugin';
import { DemoCheckoutPlugin, DemoGuestStrategy, cashHandoff, cash, mobile, demoRate, demoProcess, receiptAccess } from './plugins/demo/checkout.plugin';
import { defaultOrderProcess, defaultFulfillmentProcess, defaultShippingCalculator } from '@vendure/core';
import { HomepagePlugin } from './plugins/homepage/homepage.plugin';
import { FavoritesPlugin } from './plugins/favorites/favorites.plugin';
import { CustomerCarePlugin } from './plugins/crm/crm.plugin';
import { BusinessReportsPlugin } from './plugins/reports/reports.plugin';
import { CampaignsPlugin } from './plugins/campaigns/campaigns.plugin';
import { DEFAULT_CHANNEL_CODE } from '@vendure/common/lib/shared-constants';
import {
    LanguageCode,
    NativeAuthenticationStrategy,
    dummyPaymentHandler,
    DefaultJobQueuePlugin,
    DefaultSchedulerPlugin,
    DefaultSearchPlugin,
    VendureConfig,
} from '@vendure/core';
import { demoEmailHandlers } from './plugins/demo/mail';
import { EmailPlugin, FileBasedTemplateLoader } from '@vendure/email-plugin';
import { AssetServerPlugin } from '@vendure/asset-server-plugin';
import { DashboardPlugin } from '@vendure/dashboard/plugin';
import { GraphiqlPlugin } from '@vendure/graphiql-plugin';
import 'dotenv/config';
import path from 'path';
import { SeoPlugin } from './plugins/seo/seo.plugin';
import { AiSearchPlugin } from './plugins/ai-search/ai-search.plugin';

const serverPort = Number(process.env.VENDURE_SERVER_PORT);
const localOrigins = ['http://localhost:3000', 'http://localhost:3001',
    'http://127.0.0.1:3000', 'http://127.0.0.1:3001'];
const assetUrlPrefix = localOrigins[0] + '/assets/';
const origins = process.env.CORS_ORIGINS?.split(',').map(origin => origin.trim()) ?? [];
// The installed two-origin file predates localhost. Only accept that exact pair or the full list.
const expected = origins.length === 2 ? localOrigins.slice(2) : localOrigins;
if (serverPort !== 3000 || origins.length !== expected.length || !expected.every(origin => origins.includes(origin)) ||
    process.env.DB_HOST !== '127.0.0.1' || Number(process.env.DB_PORT) !== 55434 ||
    process.env.DB_NAME !== 'mudan' || process.env.DB_USERNAME !== 'mudan_app' || process.env.DB_SCHEMA !== 'public') {
    throw new Error('Expected the local MUDAN server and database. Check apps/server/.env.');
}

const nativeShop = new NativeAuthenticationStrategy();

export const config: VendureConfig = {
    defaultChannelToken: DEFAULT_CHANNEL_CODE,
    apiOptions: {
        hostname: '127.0.0.1',
        port: serverPort,
        adminApiPath: 'admin-api',
        shopApiPath: 'shop-api',
        trustProxy: false,
        cors: {
            origin: localOrigins,
            credentials: true,
        },
    },
    authOptions: {
        requireVerification: true,
        shopAuthenticationStrategy: [nativeShop, new PrivateCustomerStrategy(nativeShop)],
        tokenMethod: ['bearer', 'cookie'],
        superadminCredentials: {
            identifier: process.env.SUPERADMIN_USERNAME,
            password: process.env.SUPERADMIN_PASSWORD,
        },
        cookieOptions: {
          secret: process.env.COOKIE_SECRET,
        },
    },
    dbConnectionOptions: {
        type: 'postgres',
        synchronize: false,
        migrations: [path.join(__dirname, './migrations/*.+(js|ts)')],
        logging: false,
        database: process.env.DB_NAME,
        schema: process.env.DB_SCHEMA,
        host: process.env.DB_HOST,
        port: +process.env.DB_PORT,
        username: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
    },
    orderOptions: {
        guestCheckoutStrategy: new DemoGuestStrategy(),
        orderByCodeAccessStrategy: receiptAccess, process: [defaultOrderProcess, demoProcess],
    },
    shippingOptions: { process: [defaultFulfillmentProcess, cashHandoff], shippingCalculators: [defaultShippingCalculator, demoRate] },
    paymentOptions: {
        paymentMethodHandlers: [dummyPaymentHandler, mobile, cash],
    },
    customFields: {
        Order: [
            // Only the placement transaction writes this. Expose it through authorized order views.
            { name: 'contactEmail', type: 'string', length: 180, nullable: true, internal: true },
        ],
        Product: [
            { name: 'localFabric', label: [{ languageCode: LanguageCode.en, value: 'Fabric in this language' }], type: 'localeString', nullable: true },
            { name: 'localCare', label: [{ languageCode: LanguageCode.en, value: 'Care instructions in this language' }], type: 'localeText', nullable: true },
            { name: 'localAlt', label: [{ languageCode: LanguageCode.en, value: 'Image description in this language' }], type: 'localeString', nullable: true },
            { name: 'fabric', label: [{ languageCode: LanguageCode.en, value: 'Fabric (default)' }], type: 'string', nullable: true },
            { name: 'care', label: [{ languageCode: LanguageCode.en, value: 'Care instructions (default)' }], type: 'text', nullable: true },
            { name: 'dimensions', label: [{ languageCode: LanguageCode.en, value: 'Measurements' }], type: 'string', nullable: true },
            { name: 'imageAlt', label: [{ languageCode: LanguageCode.en, value: 'Image description (default)' }], type: 'string', nullable: true },
            { name: 'shownColor', label: [{ languageCode: LanguageCode.en, value: 'Colour in the photograph' }], type: 'string', nullable: true },
        ],
        ProductOption: [
            { name: 'swatch', label: [{ languageCode: LanguageCode.en, value: 'Colour swatch (hex code)' }], type: 'string', nullable: true, pattern: '^#[0-9a-fA-F]{6}$' },
        ],
    },
    plugins: [
        PrivateRegistrationPlugin.init(privateSettings(process.env)),
        HomepagePlugin, DemoCheckoutPlugin, FavoritesPlugin, CustomerCarePlugin, BusinessReportsPlugin,
        CampaignsPlugin,
        SeoPlugin.init({ assetUrlPrefix, storefront: localOrigins[1] }),
        AiSearchPlugin.init({
            assetPrefix: assetUrlPrefix,
            key: process.env.GEMINI_API_KEY,
            model: process.env.GEMINI_MODEL,
            enabled: process.env.GEMINI_ENABLED === 'true',
            verified: process.env.GEMINI_FREE_TIER_CONFIRMED === 'true',
        }),
        GraphiqlPlugin.init(),
        AssetServerPlugin.init({
            route: 'assets',
            assetUploadDir: path.join(__dirname, '../static/assets'),
            assetUrlPrefix: ctx => ctx.req?.headers.host === '127.0.0.1:3000'
                ? 'http://127.0.0.1:3000/assets/' : assetUrlPrefix,
        }),
        DefaultSchedulerPlugin.init(),
        DefaultJobQueuePlugin.init({ useDatabaseForBuffer: true }),
        DefaultSearchPlugin.init({ bufferUpdates: false, indexStockStatus: true }),
        EmailPlugin.init({
            transport: {
                type: 'file',
                outputPath: path.join(__dirname, '../static/email/test-emails'),
            },
            handlers: demoEmailHandlers,
            templateLoader: new FileBasedTemplateLoader(path.join(__dirname, '../static/email/templates')),
            globalTemplateVars: {
                fromAddress: '"MUDAN" <noreply@mudan.invalid>',
                // The URL of the password reset page of the Vendure Dashboard.
                adminPasswordResetUrl: `${localOrigins[0]}/dashboard/reset-password`,
                // The URL of the accept-invite page of the Vendure Dashboard.
                adminInviteUrl: `${localOrigins[0]}/dashboard/accept-invite`
            },
        }),
        DashboardPlugin.init({
            route: 'dashboard',
            appDir: path.join(__dirname, '../dist/dashboard'),
            // Vendure probes HEAD / for Vite. Only probe our own API, which has no root route.
            viteDevServerPort: serverPort,
        }),
    ],
};
