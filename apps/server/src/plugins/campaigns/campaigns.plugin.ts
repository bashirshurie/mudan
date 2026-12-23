import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    ActiveOrderService,
    Allow,
    Ctx,
    ForbiddenError,
    Order,
    Permission,
    PermissionDefinition,
    PluginCommonModule,
    PromotionService,
    RequestContext,
    Transaction,
    TransactionalConnection,
    UserInputError,
    VendurePlugin,
    isGraphQlErrorResult,
} from '@vendure/core';
import gql from 'graphql-tag';
import { staff } from '../reports/reports.plugin';
import { bounded, period, PeriodInput, threshold } from '../reports/period';
import { readCare } from '../crm/customer-care';
import { Campaign, destinations, images, parseCampaign, promotions, published, selectLink, status } from './campaign';
import { audienceQuery, estimate, performance } from './metrics';

const read = new PermissionDefinition({ name: 'ReadCampaign', description: 'Preview channel campaigns' });
const manage = new PermissionDefinition({ name: 'ManageCampaign', description: 'Edit and publish channel campaigns' });
const base = [read.Permission, Permission.ReadPromotion, Permission.ReadCatalog];

type Deal = { id: number; enabled: boolean; startsAt?: Date; endsAt?: Date; couponCode?: string };
type Filters = PeriodInput & { id: string; currency: string; inactiveDays?: number; highValue?: string };

@Resolver()
class CampaignAdmin {
    constructor(
        private db: TransactionalConnection,
        private deals: PromotionService,
    ) {}

    private async access(ctx: RequestContext, extra: Permission[] = []) {
        const required = [...base, ...extra];
        if (
            ctx.apiType !== 'admin' ||
            ctx.session?.apiType !== 'admin' ||
            !ctx.activeUserId ||
            !ctx.userHasAllPermissions(required)
        )
            throw new ForbiddenError();
        const repo = this.db.getRepository(ctx, Order);
        const [actor] = await repo.query(staff, [ctx.activeUserId, ctx.session.id, ctx.channelId, required]);
        if (!actor) throw new ForbiddenError();
        return { repo, actor };
    }

    @Query()
    @Allow(read.Permission)
    async campaignWorkspace(@Ctx() ctx: RequestContext) {
        const { repo, actor } = await this.access(ctx);
        const channel = [ctx.channelId];
        const items: Campaign[] = await repo.query(
            'SELECT * FROM mudan_campaign WHERE "channelId" = $1 ORDER BY id DESC',
            channel,
        );
        const offers: Deal[] = await repo.query(promotions, channel);
        const now = new Date();
        const deals = [];
        for (const p of offers) {
            let state = !p.enabled
                ? 'Disabled'
                : p.endsAt && p.endsAt < now
                  ? 'Ended'
                  : p.startsAt && p.startsAt > now
                    ? 'Scheduled'
                    : 'Active';
            if (
                state === 'Active' &&
                p.couponCode &&
                isGraphQlErrorResult(await this.deals.validateCouponCode(ctx, p.couponCode))
            )
                state = 'Unavailable';
            deals.push({ ...p, status: state });
        }
        return {
            channelId: ctx.channelId,
            actorId: actor.id,
            items: items.map((c) => ({ ...c, status: status(c, now), enabled: c.mode === 'Enabled' })),
            images: await repo.query(images, channel),
            destinations: await repo.query(destinations, channel),
            deals,
        };
    }

    @Mutation()
    @Transaction()
    @Allow(manage.Permission)
    async saveCampaign(@Ctx() ctx: RequestContext, @Args('input') input: unknown) {
        const { repo } = await this.access(ctx, [manage.Permission]);
        const c = parseCampaign(input);
        const channel = ctx.channelId;
        if (c.mode !== 'Archived') {
            if (
                !(await repo.query(`SELECT 1 FROM (${destinations}) d WHERE target = $2`, [channel, c.destination]))
                    .length
            )
                throw new UserInputError('Choose a visible bilingual destination in this channel.');
            if (c.assetId && !(await repo.query(`${images} AND a.id = $2`, [channel, c.assetId])).length)
                throw new UserInputError('Choose a channel image.');
            const deal =
                c.promotionId && (await repo.query(`${promotions} AND p.id = $2`, [channel, c.promotionId]))[0];
            if (c.promotionId && !deal) throw new UserInputError('Choose a channel promotion.');
            if (c.publicCoupon && !deal?.couponCode)
                throw new UserInputError('Choose a coupon promotion or clear public coupon.');
        }
        const params = [
            channel,
            c.slug,
            c.name,
            c.objective,
            c.audience,
            c.medium,
            c.startsAt,
            c.endsAt,
            c.mode,
            c.en,
            c.so,
            c.destination,
            c.assetId,
            c.promotionId,
            c.publicCoupon,
        ];
        const fields = `name,objective,audience,medium,"startsAt","endsAt",mode,en,so,destination,"assetId","promotionId","publicCoupon"`;
        const values = '$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15';
        if (c.mode === 'Archived' && !c.id) throw new UserInputError('Save the campaign before archiving.');
        // Archive changes only the mode. A stale editor cannot overwrite another publication.
        const sql =
            c.mode === 'Archived'
                ? `UPDATE mudan_campaign SET mode='Archived',revision=revision+1
                WHERE "channelId"=$1 AND slug=$2 AND id=$3 AND revision=$4 AND mode <> 'Archived'`
                : c.id
                  ? `UPDATE mudan_campaign SET (${fields})=(${values}),revision=revision+1
                WHERE "channelId"=$1 AND slug=$2 AND id=$16 AND revision=$17 AND mode <> 'Archived'`
                  : `INSERT INTO mudan_campaign ("channelId",slug,${fields}) VALUES ($1,$2,${values})
                ON CONFLICT ("channelId",slug) DO NOTHING`;
        const [row] = await repo.query(
            `WITH saved AS (${sql} RETURNING id) SELECT id FROM saved`,
            c.mode === 'Archived' ? [channel, c.slug, c.id, c.revision] : c.id ? [...params, c.id, c.revision] : params,
        );
        if (!row)
            throw new UserInputError(
                c.id
                    ? 'Refresh this campaign. Its slug is permanent and archives are read-only.'
                    : 'That slug is already in use in this channel.',
            );
        return row.id;
    }

    private async scope(ctx: RequestContext, f: Filters, audience = false) {
        const { repo, actor } = await this.access(ctx, [
            Permission.ReadOrder,
            ...(audience ? [Permission.ReadCustomer, readCare.Permission] : []),
        ]);
        if (
            !/^[1-9]\d{0,9}$/.test(f.id) ||
            Number(f.id) > 2147483647 ||
            ![ctx.channel.defaultCurrencyCode, ...ctx.channel.availableCurrencyCodes].some((c) => c === f.currency)
        )
            throw new UserInputError('Invalid campaign or currency.');
        const [c] = await repo.query(
            `SELECT c.*, p."couponCode" FROM mudan_campaign c
            LEFT JOIN (${promotions}) p ON p.id=c."promotionId" WHERE c."channelId"=$1 AND c.id=$2`,
            [ctx.channelId, f.id],
        );
        if (!c) throw new ForbiddenError();
        const now = new Date();
        const range = period(f, now);
        const params = [ctx.channelId, f.currency, ...range.bounds];
        const info = {
            actorId: actor.id,
            channelId: ctx.channelId,
            start: range.start,
            end: range.end,
            currency: f.currency,
        };
        return { repo, c, now, params, info };
    }

    @Query()
    @Allow(read.Permission)
    async campaignSales(@Ctx() ctx: RequestContext, @Args('input') f: Filters) {
        const { repo, c, params, info } = await this.scope(ctx, f);
        const [row] = await repo.query(performance, [...params.slice(0, 4), c.id, c.promotionId, c.couponCode]);
        return { ...info, ...row, redemptions: c.couponCode ? row.redemptions : null };
    }

    @Query()
    @Allow(read.Permission)
    async campaignAudience(@Ctx() ctx: RequestContext, @Args('input') f: Filters) {
        const { repo, c, params, info, now } = await this.scope(ctx, f, true);
        const rows = await repo.query(audienceQuery, [
            ...params,
            now,
            threshold(f.highValue, f.currency),
            bounded(f.inactiveDays ?? 90, 1, 36500),
            c.audience,
            c.medium,
        ]);
        return { ...info, ...estimate(rows, c.medium), audience: c.audience, medium: c.medium };
    }
}

@Resolver()
class CampaignShop {
    constructor(
        private db: TransactionalConnection,
        private deals: PromotionService,
        private orders: ActiveOrderService,
    ) {}

    @Query()
    @Allow(Permission.Public)
    async mudanCampaign(@Ctx() ctx: RequestContext, @Args('slug') code: string) {
        const c = await published(this.db, ctx, code);
        if (!c) return null;
        let coupon: string | undefined;
        if (c.publicCoupon && c.promotionId) {
            const [p] = await this.db
                .getRepository(ctx, Order)
                .query(`${promotions} AND p.id=$2`, [ctx.channelId, c.promotionId]);
            if (p?.enabled && p.couponCode && (!p.startsAt || p.startsAt <= new Date())) {
                const deal = await this.deals.validateCouponCode(ctx, p.couponCode);
                if (!isGraphQlErrorResult(deal) && String(deal.id) === String(p.id)) coupon = p.couponCode;
            }
        }
        return { ...(ctx.languageCode === 'so' ? c.so : c.en), preview: c.preview, coupon };
    }

    @Mutation()
    @Transaction()
    @Allow(Permission.Owner)
    async chooseCampaign(@Ctx() ctx: RequestContext, @Args('slug') code: string) {
        if (!ctx.session || ctx.apiType !== 'shop' || (ctx.activeUserId && ctx.session.apiType !== 'shop')) return null;
        const c = await published(this.db, ctx, code);
        if (!c) return null;
        const bag = await this.orders.getActiveOrder(ctx, undefined);
        const [selected] = await this.db
            .getRepository(ctx, Order)
            .query(selectLink, [ctx.channelId, c.id, ctx.session.id, ctx.activeUserId ?? null, bag?.id ?? null]);
        return selected ? c.destination : null;
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.9.0',
    dashboard: './dashboard/index.tsx',
    configuration: (config) => {
        config.authOptions.customPermissions.push(read, manage);
        return config;
    },
    shopApiExtensions: {
        resolvers: [CampaignShop],
        schema: gql`
            type CampaignPage {
                title: String!
                message: String!
                cta: String!
                preview: String
                coupon: String
            }
            extend type Query {
                mudanCampaign(slug: String!): CampaignPage
            }
            extend type Mutation {
                chooseCampaign(slug: String!): String
            }
        `,
    },
    adminApiExtensions: {
        resolvers: [CampaignAdmin],
        schema: gql`
            type CampaignCopy {
                title: String!
                message: String!
                cta: String!
            }
            input CampaignCopyInput {
                title: String!
                message: String!
                cta: String!
            }
            type Campaign {
                id: ID!
                revision: Int!
                slug: String!
                name: String!
                objective: String!
                audience: String!
                medium: String!
                startsAt: DateTime!
                endsAt: DateTime!
                mode: String!
                enabled: Boolean!
                status: String!
                en: CampaignCopy!
                so: CampaignCopy!
                destination: String!
                assetId: ID
                promotionId: ID
                publicCoupon: Boolean!
            }
            input CampaignInput {
                id: ID
                revision: Int
                slug: String!
                name: String!
                objective: String!
                audience: String!
                medium: String!
                startsAt: String!
                endsAt: String!
                mode: String!
                en: CampaignCopyInput!
                so: CampaignCopyInput!
                destination: String!
                assetId: ID
                promotionId: ID
                publicCoupon: Boolean!
            }
            type CampaignImage {
                id: ID!
                preview: String!
            }
            type CampaignDestination {
                target: String!
                label: String!
            }
            type CampaignDeal {
                id: ID!
                name: String
                status: String!
                startsAt: DateTime
                endsAt: DateTime
                couponCode: String
            }
            type CampaignWorkspace {
                channelId: ID!
                actorId: ID!
                items: [Campaign!]!
                deals: [CampaignDeal!]!
                destinations: [CampaignDestination!]!
                images: [CampaignImage!]!
            }
            input CampaignFilters {
                id: ID!
                currency: String!
                days: Int
                start: String
                end: String
                highValue: String
                inactiveDays: Int
            }
            type CampaignSales {
                channelId: ID!
                actorId: ID!
                start: String!
                end: String!
                currency: String!
                orders: Int!
                value: String!
                refunded: String!
                net: String!
                redemptions: Int
            }
            type CampaignAudience {
                channelId: ID!
                actorId: ID!
                start: String!
                end: String!
                currency: String!
                medium: String!
                audience: String!
                population: Int!
                eligible: Int
            }
            extend type Query {
                campaignWorkspace: CampaignWorkspace!
                campaignSales(input: CampaignFilters!): CampaignSales!
                campaignAudience(input: CampaignFilters!): CampaignAudience!
            }
            extend type Mutation {
                saveCampaign(input: CampaignInput!): ID!
            }
        `,
    },
})
export class CampaignsPlugin {}
