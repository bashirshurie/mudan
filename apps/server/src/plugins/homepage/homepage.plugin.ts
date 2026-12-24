import { Query, Resolver } from '@nestjs/graphql';
import {
    Allow, AssetService, Ctx, Permission, PermissionDefinition, PluginCommonModule, ProductService,
    RequestContext, SettingsStoreScopes, SettingsStoreService, TransactionalConnection, VendurePlugin,
} from '@vendure/core';
import gql from 'graphql-tag';
import { published } from '../campaigns/campaign';
import { z } from 'zod';

const manageHomepage = new PermissionDefinition({
    name: 'ManageHomepage',
    description: 'Edit and publish homepage content on the active channel',
});
const text = z.string().trim().min(1).max(250);
const id = z.string().regex(/^[1-9]\d*$/);
export const homepage = z.strictObject({
    so: z.strictObject({
        title: text, eyebrow: text, tagline: text, alt: text, actionLabel: text,
        featuredHeading: text, lookLabel: text, lookDescription: text,
    }).partial().optional(),
    published: z.boolean(),
    bannerVisible: z.boolean(),
    title: text, eyebrow: text, tagline: text, alt: text,
    desktopId: id, mobileId: id,
    actionLabel: text,
    target: z.string().regex(/^\/(?:search|(?:collection|product|campaigns)\/[a-z0-9]+(?:-[a-z0-9]+)*)$/),
    featuredHeading: text,
    featuredIds: z.array(id).max(40).refine(ids => new Set(ids).size === ids.length),
    lookLabel: text, lookDescription: text,
    look: z.array(z.strictObject({ productId: id, color: text })).max(12),
});

type Homepage = z.infer<typeof homepage>;
function referencedIds(page: Homepage) {
    return [...new Set([...page.featuredIds, ...page.look.map(item => item.productId)])];
}

@Resolver()
class HomepageResolver {
    constructor(
        private db: TransactionalConnection,
        private settings: SettingsStoreService,
        private products: ProductService,
        private assets: AssetService,
    ) {}

    @Query()
    @Allow(Permission.Public)
    async mudanHomepage(@Ctx() ctx: RequestContext) {
        const parsed = homepage.safeParse(await this.settings.get(ctx, 'mudan.homepage'));
        if (!parsed.success || !parsed.data.published) return null;
        const page = ctx.languageCode === 'so' ? { ...parsed.data, ...parsed.data.so } : parsed.data;
        const ids = referencedIds(page);
        const products = ids.length ? await this.products.findByIds(ctx, ids) : [];
        const visible = new Map(products.filter(p => p.enabled).map(p => [String(p.id), p]));
        const [desktop, mobile] = page.bannerVisible ? await Promise.all(
            [page.desktopId, page.mobileId].map(assetId => this.assets.findOne(ctx, assetId))
        ) : [];
        const target = page.target.startsWith('/campaigns/') &&
            !await published(this.db, ctx, page.target.split('/')[2]) ? '/search' : page.target;
        const banner = desktop && mobile ? { ...page, target, desktop, mobile } : null;
        return {
            banner,
            featuredHeading: page.featuredHeading,
            featured: page.featuredIds.map(key => visible.get(key)).filter(Boolean),
            lookLabel: page.lookLabel,
            lookDescription: page.lookDescription,
            look: page.look.filter(item => visible.has(item.productId))
                .map(item => ({ product: visible.get(item.productId), color: item.color })),
        };
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.9.0',
    dashboard: './dashboard/index.tsx',
    configuration: config => {
        config.authOptions.customPermissions.push(manageHomepage);
        config.settingsStoreFields.mudan = [{
            name: 'homepage',
            scope: SettingsStoreScopes.channel,
            requiresPermission: manageHomepage.Permission,
            async validate(value, injector, ctx) {
                const parsed = homepage.safeParse(value);
                if (!parsed.success) return 'Check required fields, unique featured items and the internal link.';
                const page = parsed.data;
                if (page.target.startsWith('/campaigns/') &&
                    !await published(injector.get(TransactionalConnection),ctx,page.target.split('/')[2])) {
                    return 'Choose an active campaign in this channel or use /search.';
                }
                const ids = referencedIds(page);
                const products = ids.length ? await injector.get(ProductService).findByIds(ctx, ids) : [];
                if (products.length !== ids.length) return 'Choose products in the current channel.';
                for (const key of [page.desktopId, page.mobileId]) {
                    const asset = await injector.get(AssetService).findOne(ctx, key);
                    if (!asset || asset.type !== 'IMAGE') return 'Choose two valid channel images.';
                }
            },
        }];
        return config;
    },
    shopApiExtensions: {
        schema: gql`
            type MudanBanner {
                title: String!, eyebrow: String!, tagline: String!, alt: String!,
                actionLabel: String!, target: String!, desktop: Asset!, mobile: Asset!
            }
            type MudanLookItem { product: Product!, color: String! }
            type MudanHomepage {
                banner: MudanBanner, featuredHeading: String!, featured: [Product!]!,
                lookLabel: String!, lookDescription: String!, look: [MudanLookItem!]!
            }
            extend type Query { mudanHomepage: MudanHomepage }
        `,
        resolvers: [HomepageResolver],
    },
})
export class HomepagePlugin {}
