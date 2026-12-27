import { Injectable } from '@nestjs/common';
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
    TransactionalConnection,
    Type,
    UserInputError,
    VendurePlugin,
} from '@vendure/core';
import gql from 'graphql-tag';
import { z } from 'zod';
import { staff } from '../reports/reports.plugin';
import { BudgetService, optionsToken } from './budget';
import { catalogInput } from './page';
import { ShoppingCatalog, NarrowRequest } from './catalog';
import { interpret, faqKey, messageLanguage, pieces, policy, request, settings } from './intent';
import { configured, Options } from './provider';

const read = new PermissionDefinition({
    name: 'ReadAiSearch',
    description: 'Review shopping assistant settings and aggregate usage',
});
const edit = new PermissionDefinition({
    name: 'ManageAiSearch',
    description: 'Manage shopping assistance and run counted provider checks',
});

@Injectable()
export class AiAccess {
    constructor(private db: TransactionalConnection) {}
    async require(ctx: RequestContext, manage = false) {
        const grants = [Permission.ReadCatalog, read.Permission, ...(manage ? [edit.Permission] : [])];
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
}
@Resolver()
class AiAdmin {
    constructor(
        private access: AiAccess,
        private budget: BudgetService,
        private catalog: ShoppingCatalog,
    ) {}
    @Query()
    @Allow(read.Permission)
    async aiWorkspace(@Ctx() ctx: RequestContext) {
        await this.access.require(ctx);
        return {
            channel: String(ctx.channelId),
            settings: await this.budget.config(ctx),
            ...(await this.budget.report(ctx)),
        };
    }
    @Mutation()
    @Allow(edit.Permission)
    async saveAiSearch(@Ctx() ctx: RequestContext, @Args('input') input: unknown) {
        await this.access.require(ctx, true);
        const parsed = z.strictObject({ channel: z.string(), settings }).safeParse(input);
        if (!parsed.success || parsed.data.channel !== String(ctx.channelId))
            throw new UserInputError(
                'Check limits, plain text and unique synonyms. Leave policy answers to the store.',
            );
        return this.budget.save(ctx, parsed.data.settings);
    }
    @Mutation()
    @Allow(edit.Permission)
    async testAiSearch(@Ctx() ctx: RequestContext, @Args('channel') channel: string) {
        await this.access.require(ctx, true);
        if (channel !== String(ctx.channelId)) throw new ForbiddenError();
        const intent = interpret(ctx.languageCode === 'so' ? 'jaakado qiimo fiican' : 'jackets good value');
        const reason = await this.budget.refine(ctx, intent, 'test', true);
        const hits = await this.catalog.find(ctx, intent);
        return {
            reason,
            goal: reason === 'live' ? intent.cue : null,
            matchingProducts: new Set(hits.filter((r) => r.available).map((r) => r.product)).size,
        };
    }
}

@Resolver()
export class AiShop {
    constructor(
        private budget: BudgetService,
        private catalog: ShoppingCatalog,
    ) {}
    @Query()
    @Allow(Permission.Public)
    async shoppingGuide(@Ctx() ctx: RequestContext) {
        const s = await this.budget.config(ctx);
        const { welcome, prompts } = ctx.languageCode === 'so' ? s.so : s.en;
        return {
            assistant: s.assistant,
            search: s.search,
            external: s.external && configured(this.budget.options),
            welcome,
            prompts,
        };
    }

    @Query()
    @Allow(Permission.Public)
    async catalogPage(@Ctx() ctx: RequestContext, @Args('input') value: unknown) {
        const parsed = catalogInput.safeParse(value);
        if (!parsed.success) throw new UserInputError('Invalid catalog filters.');
        const s = await this.budget.config(ctx);
        return this.catalog.page(ctx, parsed.data, s.search ? s.synonyms : []);
    }

    // This read path is always local, including URL navigation, sorting and language changes.
    @Query()
    @Allow(Permission.Public)
    async shoppingMatches(@Ctx() ctx: RequestContext, @Args('text') text: string) {
        if (!text.trim() || text.length > 240) return null;
        const s = await this.budget.config(ctx);
        if (!s.search) return null;
        const intent = interpret(text, {}, s.synonyms);
        if (!Object.keys(intent.filters).length || intent.ambiguous) return null;
        const hits = await this.catalog.find(ctx, intent);
        if (!hits.length && Object.keys(intent.filters).length === 1 && intent.filters.term) return null;
        return {
            ids: hits.map((row) => row.id),
            parts: pieces(intent.filters, ctx.languageCode === 'so'),
            sort: intent.filters.sort,
        };
    }

    @Mutation()
    @Allow(Permission.Public)
    async askShop(@Ctx() ctx: RequestContext, @Args('input') input: unknown) {
        const parsed = request.safeParse(input);
        if (!parsed.success) throw new UserInputError('Use a short shopping question.');
        const { kind, text, previous, external } = parsed.data;
        const s = await this.budget.config(ctx);
        const language = messageLanguage(text, ctx.languageCode);
        if (kind === 'chat' && language !== ctx.languageCode) {
            // Shadow only the translation preference. Preserve the request, session, transaction and channel.
            ctx = Object.create(ctx, {languageCode: {value: language}});
        }
        const so = ctx.languageCode === 'so';
        if (!(kind === 'chat' ? s.assistant : s.search)) return { reason: 'disabled' };
        const finish = async (reason: string, data: object, empty = false) => {
            await this.budget.record(ctx, reason, empty).catch(() => undefined);
            return { reason, ...data };
        };
        if (kind === 'chat') {
            if (policy(text)) return finish('local', { answer: await this.catalog.policyAnswer(ctx, text) });
            const faq = (so ? s.so : s.en).faq.find((f) => faqKey(f.question) === faqKey(text));
            if (faq) return finish('local', { answer: faq.answer });
        }
        try {
        const intent = interpret(text, kind === 'chat' ? previous : {}, s.synonyms);
        const f = intent.filters;
        const clarify = {
            answer: so
                ? 'Dharkee ayaad rabtaa? Qor hal nooc, midab ama miisaaniyad.'
                : 'Which garment would you like? Try one style, color or budget.',
        };
        if (intent.ambiguous || !Object.keys(f).length) return finish('private', clarify);
        // Verify unknown words against actual public product names before using them as local constraints.
        if (f.term) {
            const candidates = await this.catalog.find(ctx, { ...intent, filters: { term: f.term } });
            if (!candidates.length)
                return finish(
                    'private',
                    {
                        answer: so
                            ? 'Wax u dhigma ma helin. Qor magac, midab ama cabbir.'
                            : 'No match for that request. Try a product name, color or size.',
                    },
                    true,
                );
        }
        let hits = await this.catalog.find(ctx, intent);
        let reason = 'local';
        // An interpretation cannot help choose between sizes of the same style.
        if (external && s.external && new Set(hits.filter((h) => h.available).map((h) => h.product)).size > 1) {
            reason = await this.budget.refine(ctx, intent, kind, true).catch(() => 'server');
            // Stock, pricing and channel visibility can change while the network request is in flight.
            if (!['local', 'private', 'minute', 'daily', 'busy', 'frequency', 'cooldown'].includes(reason))
                hits = await this.catalog.find(ctx, intent);
        }
        const parts = pieces(f, so);
        const goal = reason === 'live' ? intent.cue : undefined;
        if (kind === 'search')
            return finish(reason, { query: parts.map((p) => p.query).join(' '), parts, goal }, !hits.length);
        const { empty, ...reply } = this.catalog.reply(ctx, intent, hits);
        return finish(reason, { ...reply, previous: f, parts, goal }, empty);
        } catch (error) {
            if (!(error instanceof NarrowRequest)) throw error;
            return finish('local', {answer: so
                ? 'Doorashooyin badan ayaa jira. Ku dar nooca dharka, midabka ama cabbirka.'
                : 'There are many options. Add a garment, colour or size, or browse all results in search.'});
        }
    }
}
@VendurePlugin({
    imports: [PluginCommonModule],
    providers: [
        AiAccess,
        BudgetService,
        ShoppingCatalog,
        { provide: optionsToken, useFactory: () => AiSearchPlugin.options },
    ],
    dashboard: './dashboard/index.tsx',
    configuration: (config) => {
        config.authOptions.customPermissions.push(read, edit);
        config.settingsStoreFields.mudanAi = ['configuration', 'usage', 'budget'].map((name) => ({
            name,
            scope: name === 'budget' ? SettingsStoreScopes.global : SettingsStoreScopes.channel,
            readonly: true,
            requiresPermission: Permission.SuperAdmin,
        }));
        return config;
    },
    adminApiExtensions: {
        resolvers: [AiAdmin],
        schema: gql`
            extend type Query {
                aiWorkspace: JSON!
            }
            extend type Mutation {
                saveAiSearch(input: JSON!): Boolean!
                testAiSearch(channel: String!): JSON!
            }
        `,
    },
    shopApiExtensions: {
        resolvers: [AiShop],
        schema: gql`
            extend type Query {
                catalogPage(input: JSON!): JSON!
                shoppingGuide: JSON!
                shoppingMatches(text: String!): JSON
            }
            extend type Mutation {
                askShop(input: JSON!): JSON!
            }
        `,
    },
    compatibility: '^3.9.0',
})
export class AiSearchPlugin {
    static options: Options;
    static init(options: Options): Type<AiSearchPlugin> {
        this.options = options;
        return AiSearchPlugin;
    }
}
