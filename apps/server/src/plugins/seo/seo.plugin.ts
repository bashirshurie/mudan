import { Inject, Injectable } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow,
    Channel,
    Ctx,
    ForbiddenError,
    Permission,
    PermissionDefinition,
    PluginCommonModule,
    RequestContext,
    SettingsStoreScopes,
    SettingsStoreService,
    Transaction,
    TransactionalConnection,
    Type,
    UserInputError,
    VendurePlugin,
} from '@vendure/core';
import gql from 'graphql-tag';
import { staff } from '../reports/reports.plugin';
import { SEO_PLUGIN_OPTIONS, settingsKey } from './constants';
import { assetsSql, buildPages, catalogSql, change, homeSources, initial, Settings, Source } from './catalog';
import type { Image, PluginInitOptions } from './types';

const read = new PermissionDefinition({ name: 'ReadSeo', description: 'Review channel SEO and published content' });
const manage = new PermissionDefinition({ name: 'ManageSeo', description: 'Edit channel SEO settings and overrides' });

@Injectable()
export class SeoService {
    constructor(
        private db: TransactionalConnection,
        private store: SettingsStoreService,
        @Inject(SEO_PLUGIN_OPTIONS) readonly options: PluginInitOptions,
    ) {}

    async access(ctx: RequestContext, edit = false) {
        const grants = [Permission.ReadCatalog, read.Permission, ...(edit ? [manage.Permission] : [])];
        if (
            ctx.apiType !== 'admin' ||
            ctx.session?.apiType !== 'admin' ||
            !ctx.activeUserId ||
            !ctx.userHasAllPermissions(grants)
        )
            throw new ForbiddenError();
        const [actor] = await this.db
            .getRepository(ctx, Channel)
            .query(staff, [ctx.activeUserId, ctx.session.id, ctx.channelId, grants]);
        if (!actor) throw new ForbiddenError();
    }

    async snapshot(ctx: RequestContext) {
        const repo = this.db.getRepository(ctx, Channel);
        const channel = [ctx.channelId];
        const values = await this.store.getMany(ctx, [settingsKey, 'mudan.homepage']);
        const settings = (values[settingsKey] as Settings | undefined) ?? initial;
        const files: { id: string; preview: string; name: string }[] = await repo.query(assetsSql, channel);
        const images: Image[] = files.flatMap(({ id, preview, name }) => {
            if (!preview?.startsWith('preview/') || preview.split('/').some((p) => !p || p === '.' || p === '..'))
                return [];
            return [
                { id, name, url: this.options.assetUrlPrefix + preview.split('/').map(encodeURIComponent).join('/') },
            ];
        });
        const sources: Source[] = await repo.query(catalogSql, channel);
        const [home] = await repo.query(
            `SELECT "updatedAt" FROM settings_store_entry
            WHERE key='mudan.homepage' AND scope=$1`,
            ['channel:' + ctx.channelId],
        );
        sources.push(...homeSources(values['mudan.homepage'], images, home?.updatedAt));
        return { settings, images, pages: buildPages(sources, images, settings) };
    }

    async save(ctx: RequestContext, input: unknown) {
        await this.access(ctx, true);
        const parsed = change.safeParse(input);
        if (!parsed.success || parsed.data.channel !== String(ctx.channelId))
            throw new UserInputError('Check the channel, text lengths and template. Use plain text.');
        const { key, value, revision } = parsed.data;
        // Serialize first-time writes too. Reject stale snapshots instead of replacing another editor’s work.
        await this.db
            .getRepository(ctx, Channel)
            .query('SELECT id FROM channel WHERE id=$1 FOR UPDATE', [ctx.channelId]);
        const { settings, images, pages } = await this.snapshot(ctx);
        if (settings.revision !== revision)
            throw new UserInputError('SEO settings have changed. Refresh before editing.');
        if (value.imageId && !images.some((i) => i.id === value.imageId))
            throw new UserInputError('Choose a channel image.');
        const next = { ...settings, revision: revision + 1, overrides: { ...settings.overrides } };
        if ('template' in value) {
            next.defaults = value;
        } else {
            if (!pages.some((row) => row.key === key)) throw new UserInputError('Page unavailable in this channel.');
            if (value.title || value.description || value.imageId) next.overrides[key] = value;
            else delete next.overrides[key];
        }
        const result = await this.store.set(ctx, settingsKey, next);
        if (!result.result) throw new UserInputError('Could not save SEO settings.');
        return true;
    }
}

@Resolver()
class SeoAdmin {
    constructor(private seo: SeoService) {}

    @Query()
    @Allow(read.Permission)
    async seoWorkspace(@Ctx() ctx: RequestContext) {
        await this.seo.access(ctx);
        const { settings, images, pages } = await this.seo.snapshot(ctx);
        return {
            channel: String(ctx.channelId),
            actor: String(ctx.activeUserId),
            storefront: this.seo.options.storefront,
            revision: settings.revision,
            defaults: settings.defaults,
            images,
            pages,
        };
    }

    @Mutation()
    @Transaction()
    @Allow(manage.Permission)
    saveSeo(@Ctx() ctx: RequestContext, @Args('input') input: unknown) {
        return this.seo.save(ctx, input);
    }
}

@Resolver()
class SeoShop {
    constructor(private seo: SeoService) {}

    @Query()
    @Allow(Permission.Public)
    async mudanSeo(@Ctx() ctx: RequestContext, @Args('path') path?: string) {
        const { pages } = await this.seo.snapshot(ctx);
        return pages.filter((row) => row.eligible && (path == null || path === row.path));
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    providers: [SeoService, { provide: SEO_PLUGIN_OPTIONS, useFactory: () => SeoPlugin.options }],
    dashboard: './dashboard/index.tsx',
    configuration: (config) => {
        config.authOptions.customPermissions.push(read, manage);
        // Only the checked mutation can write. The native generic Settings API cannot bypass it.
        config.settingsStoreFields.mudanSeo = [
            {
                name: 'metadata',
                scope: SettingsStoreScopes.channel,
                readonly: true,
                requiresPermission: Permission.SuperAdmin,
            },
        ];
        return config;
    },
    adminApiExtensions: {
        resolvers: [SeoAdmin],
        schema: gql`
            extend type Query {
                seoWorkspace: JSON!
            }
            extend type Mutation {
                saveSeo(input: JSON!): Boolean!
            }
        `,
    },
    shopApiExtensions: {
        resolvers: [SeoShop],
        schema: gql`
            type MudanSeoPage {
                path: String!
                en: String
                so: String
                title: String!
                name: String!
                description: String!
                image: String!
                alt: String!
                brand: String!
                modified: DateTime
            }
            extend type Query {
                mudanSeo(path: String): [MudanSeoPage!]!
            }
        `,
    },
    compatibility: '^3.9.0',
})
export class SeoPlugin {
    static options: PluginInitOptions;

    static init(options: PluginInitOptions): Type<SeoPlugin> {
        this.options = options;
        return SeoPlugin;
    }
}
