import { isPrivateSession } from '../demo/registration.plugin';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow, Ctx, Customer, ForbiddenError, ID, Permission, PluginCommonModule, ProductService,
    ProductVariantService, RequestContext, Transaction, TransactionalConnection, UserInputError, VendurePlugin,
} from '@vendure/core';
import gql from 'graphql-tag';

const limit = 100;
type Favorite = { productId: number; variantId: number | null };

function reference(value: ID) {
    if (!/^[1-9]\d{0,9}$/.test(String(value)) || Number(value) > 2147483647) {
        throw new UserInputError('Invalid reference');
    }
    return Number(value);
}

@Resolver()
class FavoritesResolver {
    constructor(private db: TransactionalConnection, private products: ProductService,
                private variants: ProductVariantService) {}

    // Serialize changes per customer so concurrent requests cannot exceed the list limit.
    private async owner(ctx: RequestContext, lock = false): Promise<ID> {
        if (!ctx.activeUserId || ctx.apiType !== 'shop' || ctx.session?.apiType !== 'shop') throw new ForbiddenError();
        const query = this.db.getRepository(ctx, Customer).createQueryBuilder('customer')
            .innerJoin('customer.user', 'shopper', 'shopper.id = :id AND (shopper.verified = true OR :local)',
                { id: ctx.activeUserId, local: isPrivateSession(ctx) })
            .innerJoin('customer.channels', 'channel', 'channel.id = :channel', { channel: ctx.channelId })
            .where('customer.deletedAt IS NULL AND shopper.deletedAt IS NULL')
            .select('customer.id');
        if (lock) query.setLock('pessimistic_write', undefined, ['customer']);
        const customer = await query.getOne();
        if (!customer) throw new ForbiddenError();
        return customer.id;
    }

    private rows(ctx: RequestContext, customerId: ID): Promise<Favorite[]> {
        return this.db.getRepository(ctx, Customer).query(
            `SELECT "productId", "variantId" FROM mudan_favorite
             WHERE "customerId" = $1 AND "channelId" = $2
             ORDER BY "updatedAt" DESC, "productId" LIMIT $3`, [customerId, ctx.channelId, limit]);
    }

    @Query()
    @Allow(Permission.Authenticated)
    async myFavorites(@Ctx() ctx: RequestContext) {
        return this.rows(ctx, await this.owner(ctx));
    }

    @Mutation()
    @Transaction()
    @Allow(Permission.Authenticated)
    async addFavorite(@Ctx() ctx: RequestContext, @Args() args: { productId: ID; variantId?: ID | null }) {
        const owner = await this.owner(ctx, true);
        const productId = reference(args.productId);
        const variantId = args.variantId == null ? null : reference(args.variantId);
        const current = await this.rows(ctx, owner);
        if (current.length >= limit && !current.some(row => row.productId === productId)) {
            throw new UserInputError('Favorites full');
        }
        const product = await this.products.findOne(ctx, productId, []);
        if (!product?.enabled) throw new UserInputError('Unavailable');
        const { items } = await this.variants.getVariantsByProductId(ctx, productId,
            variantId ? { filter: { id: { eq: String(variantId) } } } : {}, []);
        // Only offer published variants in the active channel with a live price and saleable stock.
        let available = false;
        for (const item of items) {
            if (item.enabled && item.currencyCode === ctx.currencyCode && item.priceWithTax != null &&
                await this.variants.getSaleableStockLevel(ctx, item) > 0) {
                available = true;
                break;
            }
        }
        if (!available) throw new UserInputError('Unavailable');
        await this.db.getRepository(ctx, Customer).query(
            `INSERT INTO mudan_favorite ("customerId", "channelId", "productId", "variantId")
             VALUES ($1, $2, $3, $4)
             ON CONFLICT ("customerId", "channelId", "productId") DO UPDATE
             SET "variantId" = EXCLUDED."variantId", "updatedAt" = now()
             WHERE EXCLUDED."variantId" IS NOT NULL
               AND mudan_favorite."variantId" IS DISTINCT FROM EXCLUDED."variantId"`,
            [owner, ctx.channelId, productId, variantId]);
        return this.rows(ctx, owner);
    }

    @Mutation()
    @Transaction()
    @Allow(Permission.Authenticated)
    async removeFavorite(@Ctx() ctx: RequestContext, @Args('productId') productId: ID) {
        const owner = await this.owner(ctx, true);
        await this.db.getRepository(ctx, Customer).query(
            'DELETE FROM mudan_favorite WHERE "customerId" = $1 AND "channelId" = $2 AND "productId" = $3',
            [owner, ctx.channelId, reference(productId)]);
        return this.rows(ctx, owner);
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    compatibility: '^3.9.0',
    shopApiExtensions: {
        schema: gql`
            type MudanFavorite { productId: ID!, variantId: ID }
            extend type Query { myFavorites: [MudanFavorite!]! }
            extend type Mutation {
                addFavorite(productId: ID!, variantId: ID): [MudanFavorite!]!
                removeFavorite(productId: ID!): [MudanFavorite!]!
            }
        `,
        resolvers: [FavoritesResolver],
    },
})
export class FavoritesPlugin {}
