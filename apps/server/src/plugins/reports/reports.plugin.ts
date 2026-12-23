import { Args, Query, Resolver } from '@nestjs/graphql';
import {
    Allow, Ctx, Customer, ForbiddenError, Permission, PermissionDefinition, PluginCommonModule,
    RequestContext, TransactionalConnection, UserInputError, VendurePlugin,
} from '@vendure/core';
import gql from 'graphql-tag';
import { readCare } from '../crm/customer-care';
import { buyers, favorites, preferences } from './buyers';
import { bags, products, sales } from './commerce';
import { bounded, period, PeriodInput, threshold } from './period';

const readFavorites = new PermissionDefinition({
    name: 'ReadFavoriteInsights', description: 'View popular Favorites in aggregate only',
});
const required = {
    SALES: [Permission.ReadOrder],
    PRODUCTS: [Permission.ReadOrder, Permission.ReadCatalog],
    BUYERS: [Permission.ReadOrder, Permission.ReadCustomer],
    BAGS: [Permission.ReadOrder],
    PREFERENCES: [Permission.ReadCustomer, readCare.Permission],
    FAVORITES: [Permission.ReadCatalog, readFavorites.Permission],
};

interface Input extends PeriodInput {
    section: keyof typeof required;
    currency?: string;
    productId?: string;
    segment?: string;
    highValue?: string;
    inactiveDays?: number;
    idleHours?: number;
    skip: number;
}

function page<T>(rows: T[]) {
    return { items: rows.slice(0, 10), hasMore: rows.length > 10 };
}

// Recheck actual channel grants and the session even if Vendure still has a
// cached session. No client-supplied channel or staff ID enters the query.
export const staff = `
    SELECT a.id FROM administrator a
    JOIN "user" u ON u.id = a."userId" AND u."deletedAt" IS NULL
    JOIN session s ON s."userId" = u.id AND s.id = $2 AND s."apiType" = 'admin'
    JOIN user_roles_role ur ON ur."userId" = u.id
    JOIN role_channels_channel rc ON rc."roleId" = ur."roleId" AND rc."channelId" = $3
    JOIN role r ON r.id = rc."roleId"
    CROSS JOIN LATERAL unnest(string_to_array(r.permissions, ',')) permission
    WHERE a."userId" = $1 AND a."deletedAt" IS NULL AND NOT s.invalidated AND s.expires > now()
    GROUP BY a.id HAVING array_agg(permission) @> $4::text[]`;

@Resolver()
class ReportsResolver {
    constructor(private db: TransactionalConnection) {}

    @Query()
    @Allow(Permission.Authenticated)
    async businessReport(@Ctx() ctx: RequestContext, @Args('input') input: Input) {
        const permissions = required[input.section];
        if (ctx.apiType !== 'admin' || !ctx.activeUserId || ctx.session?.apiType !== 'admin' ||
            !ctx.userHasAllPermissions(permissions)) throw new ForbiddenError();
        const repo = this.db.getRepository(ctx, Customer);
        const channelId = ctx.channelId;
        const [actor] = await repo.query(staff, [ctx.activeUserId, ctx.session.id, channelId, permissions]);
        if (!actor) throw new ForbiddenError();

        const now = new Date();
        const scope = { administratorId: actor.id, channelId, refreshedAt: now };
        const skip = bounded(input.skip, 0, 2147483647);
        // Each section has a distinct DTO. Unselected siblings cannot resolve
        // data, even if requested by alias or fragment in a direct Admin query.
        if (input.section === 'PREFERENCES') {
            return { ...scope, preferences: await repo.query(preferences, [channelId]) };
        }
        if (input.section === 'FAVORITES') {
            return { ...scope, favorites: page(await repo.query(favorites, [channelId, skip])) };
        }
        const currency = input.currency ?? ctx.channel.defaultCurrencyCode;
        if (![ctx.channel.defaultCurrencyCode, ...ctx.channel.availableCurrencyCodes].some(c => c === currency)) {
            throw new UserInputError('Choose a currency available on this channel.');
        }
        const params = [channelId, currency];
        if (input.section === 'BAGS') {
            const hours = bounded(input.idleHours ?? 24, 1, 8760);
            return { ...scope, currency, bags: (await repo.query(bags, [...params, now, hours]))[0] };
        }
        const range = period(input, now);
        const report = { ...scope, currency, range };
        const bounds = [...params, ...range.bounds];
        if (input.section === 'PRODUCTS') {
            if (input.productId != null && !/^[1-9]\d{0,9}$/.test(input.productId)) {
                throw new UserInputError('Invalid product.');
            }
            const product = input.productId == null ? null : bounded(Number(input.productId), 1, 2147483647);
            return { ...report, products: page(await repo.query(products, [...bounds.slice(0, 4), product, skip])) };
        }
        if (input.section === 'BUYERS') {
            const amount = threshold(input.highValue, currency);
            const days = bounded(input.inactiveDays ?? 90, 1, 36500);
            const [data] = await repo.query(buyers, [...bounds, now, amount, days, input.segment ?? 'PERIOD', skip]);
            return { ...report, buyers: { ...data, members: page(data.members) } };
        }
        return { ...report, sales: (await repo.query(sales, [...bounds, range.end]))[0] };
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.9.0',
    dashboard: './dashboard/index.tsx',
    configuration: config => {
        config.authOptions.customPermissions.push(readFavorites);
        return config;
    },
    adminApiExtensions: {
        resolvers: [ReportsResolver],
        schema: gql`
            enum ReportSection { SALES PRODUCTS BUYERS BAGS FAVORITES PREFERENCES }
            enum BuyerSegment { PERIOD FIRST RETURNING WITHIN NONE ONE REPEAT HIGH INACTIVE }
            input BusinessReportInput {
                section: ReportSection!, currency: String, days: Int, start: String, end: String
                productId: ID, segment: BuyerSegment, highValue: String, inactiveDays: Int
                idleHours: Int, skip: Int! = 0
            }
            type BusinessRange {
                start: String!, end: String!, previousStart: String!, previousEnd: String!, partial: Boolean!
            }
            type PlacementDay { day: String!, value: String!, net: String! }
            type PlacementTotals {
                orders: Int!, value: String!, average: String, paid: String!, refunded: String!, net: String!
            }
            type SalesReport { totals: [PlacementTotals!]!, trend: [PlacementDay!]! }
            type RankedProduct {
                productId: ID, variantId: ID, name: String!, sku: String, units: Int!, orders: Int!, value: String!
            }
            type RankedProducts { items: [RankedProduct!]!, hasMore: Boolean! }
            type BuyerTotals { buyers: Int!, firstTime: Int!, returning: Int!, repeat: Int!, mean: String }
            type BuyerMonth { month: String!, partial: Boolean!, retained: Int!, eligible: Int!, waiting: Int! }
            type ReportBuyer { id: ID!, registered: Boolean!, orders: Int!, latest: DateTime, value: String! }
            type ReportBuyers { items: [ReportBuyer!]!, hasMore: Boolean! }
            type BuyerReport {
                totals: [BuyerTotals!]!, unattributed: Int!, retention: [BuyerMonth!]!,
                sample: Int!, estimate: String, none: Int!, one: Int!, repeat: Int!,
                high: Int!, inactive: Int!, members: ReportBuyers!
            }
            type BagReport { active: Int!, idle: Int!, value: String! }
            type PopularFavorite { productId: ID!, name: String!, savers: Int! }
            type FavoriteReport { items: [PopularFavorite!]!, hasMore: Boolean! }
            type PreferenceCounts { medium: String!, customers: Int!, optedIn: Int!, optedOut: Int!, noChoice: Int! }
            type BusinessReport {
                administratorId: ID!, channelId: ID!, refreshedAt: DateTime!, currency: String, range: BusinessRange,
                sales: SalesReport, products: RankedProducts, buyers: BuyerReport, bags: BagReport,
                favorites: FavoriteReport, preferences: [PreferenceCounts!]
            }
            extend type Query { businessReport(input: BusinessReportInput!): BusinessReport! }
        `,
    },
})
export class BusinessReportsPlugin {}
