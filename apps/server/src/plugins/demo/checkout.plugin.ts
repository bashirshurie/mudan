import { AsyncLocalStorage } from 'node:async_hooks';
import { Args, Mutation, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import {
    Allow, ConfigService, Ctx, CustomerService, ID, LanguageCode, Order, OrderByCodeAccessStrategy,
    OrderProcess, OrderService, PaymentMethodHandler, Permission, PluginCommonModule, RequestContext,
    SessionService, ShippingCalculator, Transaction, TransactionalConnection, VendurePlugin,
    isGraphQlErrorResult, Customer, FulfillmentProcess, DefaultGuestCheckoutStrategy, Injector,
} from '@vendure/core';
import { GuestCheckoutError, EmailAddressConflictError } from '@vendure/core/dist/common/error/generated-graphql-shop-errors';
import gql from 'graphql-tag';
import { z } from 'zod';
import { deliveryFee } from './rates';
import { freezeLink } from '../campaigns/campaign';

const label = (value: string) => [{ languageCode: LanguageCode.en, value }];
export const demoRate = new ShippingCalculator({
    code: 'mudan-rate',
    description: label('MUDAN demo delivery or pickup'),
    args: {
        rate: { type: 'int', ui: { component: 'currency-form-input' }, label: label('Delivery charge') },
        threshold: { type: 'int', ui: { component: 'currency-form-input' }, label: label('Free delivery from') },
    },
    calculate: (ctx, order, args) => ({
        price: deliveryFee(order.subTotalWithTax, args.rate, args.threshold),
        priceIncludesTax: ctx.channel.pricesIncludeTax, taxRate: 0,
    }),
});

export const mobile = new PaymentMethodHandler({
    code: 'mudan-mobile', description: label('Demo Mobile Money'), args: {},
    createPayment: async (ctx, order, amount, args, metadata) => {
        if (metadata.scenario === 'decline') return { amount, state: 'Declined', errorMessage: 'Demo decline' };
        if (metadata.scenario !== 'success') return { amount, state: 'Error', errorMessage: 'Demo error' };
        return { amount, state: 'Settled', transactionId: 'demo-' + order.code };
    },
    settlePayment: async () => ({ success: true }),
    createRefund: async () => ({ state: 'Settled' }),
});
export const cash = new PaymentMethodHandler({
    code: 'mudan-cash', description: label('Demo cash due at handoff'), args: {},
    createPayment: async (ctx, order, amount) => ({ amount, state: 'Authorized', transactionId: 'cash-' + order.code }),
    settlePayment: async (ctx, order) => ({
        success: ctx.apiType === 'admin' && ctx.userHasPermissions([Permission.UpdateOrder]) &&
            !['Cancelled', 'Delivered'].includes(order.state),
    }),
    cancelPayment: async () => ({ success: true }),
});

// Authorize only the transaction that checked the complete order. Standard Shop API
// transitions cannot skip review or switch to the legacy dummy payment method.
const placing = new AsyncLocalStorage<string>();
let db: TransactionalConnection;
export const receiptAccess: OrderByCodeAccessStrategy = {
    init(injector) { db = injector.get(TransactionalConnection); },
    async canAccessOrder(ctx, order) {
        if (!ctx.session || !order.orderPlacedAt || order.active) return false;
        const owner = order.customer?.user?.id;
        if (owner != null) return ctx.activeUserId != null && String(ctx.activeUserId) === String(owner);
        if (ctx.activeUserId) return false;
        const match = await db.getRepository(ctx, Order).query(
            'SELECT 1 FROM mudan_receipt WHERE "orderId"=$1 AND "sessionId"=$2', [order.id, ctx.session.id]);
        return match.length === 1;
    },
};
export const demoProcess: OrderProcess<string> = {
    transitions: { PaymentAuthorized: { to: ['PartiallyShipped','Shipped'], mergeStrategy: 'merge' } },
    async onTransitionStart(from, to, {ctx, order}) {
        if (ctx.apiType === 'shop' && to === 'ArrangingPayment' && placing.getStore() !== String(order.id)) return 'Review required';
        if (from === 'PaymentAuthorized' && ['Shipped','PartiallyShipped'].includes(to)) {
            const payments = await db.getRepository(ctx, Order).createQueryBuilder('o')
                .innerJoinAndSelect('o.payments','p').where('o.id=:id',{id:order.id}).getOne();
            if (!payments?.payments.some(p => p.method === 'mudan-cash' && p.state === 'Authorized')) {
                return 'Only cash orders can ship before settlement';
            }
        }
        if (['Delivered','PartiallyDelivered'].includes(to)) {
            const due = await db.getRepository(ctx, Order).createQueryBuilder('o').innerJoin('o.payments','p')
                .where('o.id=:id AND p.method=:method AND p.state=:state',
                    {id:order.id,method:'mudan-cash',state:'Authorized'}).getExists();
            if (due) return 'Record cash collection before delivery';
        }
    },
};

export const cashHandoff: FulfillmentProcess<string> = {
    async onTransitionStart(from, to, {ctx, orders}) {
        if (to !== 'Delivered') return;
        for (const order of orders) {
            const unpaid = await db.getRepository(ctx, Order).createQueryBuilder('o').innerJoin('o.payments','p')
                .where('o.id=:id AND p.method=:method AND p.state=:state',
                    {id:order.id,method:'mudan-cash',state:'Authorized'}).getExists();
            if (unpaid) return 'Record simulated cash collection before handoff';
        }
    },
};

const name = z.string().trim().min(1).max(60);
export const details = z.object({
    orderId: z.coerce.string().regex(/^\d+$/), method: z.enum(['mudan-mobile','mudan-cash']),
    scenario: z.enum(['success','decline','error']), shipping: z.enum(['mudan-pickup','mudan-delivery']),
    street: z.string().trim().max(160), firstName: name, lastName: name,
    email: z.email().max(180), review: z.string().max(12000),
});

// Vendure's default strategy updates an existing guest by email. Protect both the
// native Shop mutation and demo placement, including a concurrent registration.
export class DemoGuestStrategy extends DefaultGuestCheckoutStrategy {
    private connection!: TransactionalConnection;

    override init(injector: Injector) {
        super.init(injector);
        this.connection = injector.get(TransactionalConnection);
    }

    override async setCustomerForOrder(...args: Parameters<DefaultGuestCheckoutStrategy['setCustomerForOrder']>) {
        const [ctx, order, input] = args;
        if (ctx.activeUserId) return super.setCustomerForOrder(...args);
        const repo = this.connection.getRepository(ctx, Customer);
        await repo.query('LOCK TABLE customer IN SHARE ROW EXCLUSIVE MODE');
        const existing = await repo.createQueryBuilder('c')
            .leftJoinAndSelect('c.user', 'u')
            .where('lower(trim(c.emailAddress)) = :email', { email: input.emailAddress.trim().toLowerCase() })
            .getOne();
        if (existing?.user) return new EmailAddressConflictError();
        if (existing && String(existing.id) !== String(order.customerId)) {
            return new GuestCheckoutError({ errorDetail: 'Check the guest contact details.' });
        }
        return super.setCustomerForOrder(...args);
    }
}

declare module '@vendure/core/dist/entity/custom-entity-fields' {
    interface CustomOrderFields { contactEmail?: string | null }
}

@Resolver('Order')
class OrderContactResolver {
    constructor(private customers: CustomerService) {}

    @ResolveField()
    async orderContactEmail(@Ctx() ctx: RequestContext, @Parent() order: Order) {
        const email = order.customFields?.contactEmail;
        if (!email || order.active || !order.orderPlacedAt) return null;
        if (ctx.apiType === 'admin') {
            return ctx.userHasPermissions([Permission.ReadOrder]) ? email : null;
        }
        if (ctx.activeUserId) {
            const owner = await this.customers.findOneByUserId(ctx, ctx.activeUserId);
            return owner && String(owner.id) === String(order.customerId) ? email : null;
        }
        return await receiptAccess.canAccessOrder(ctx, order) ? email : null;
    }
}

// A snapshot is a precondition, never a source of prices.
function snapshot(order: Order) {
    return JSON.stringify([order.totalWithTax,order.shippingWithTax,
        order.lines.map(l => [String(l.id),l.quantity,l.linePriceWithTax]).sort()]);
}

@Resolver()
class DemoResolver {
    constructor(private orders: OrderService, private sessions: SessionService,
        private customers: CustomerService, private config: ConfigService, private connection: TransactionalConnection) {}

    @Mutation()
    @Transaction()
    @Allow(Permission.Owner)
    async placeDemoOrder(@Ctx() ctx: RequestContext, @Args('input') input: unknown) {
        const parsed = details.safeParse(input);
        if (!parsed.success || !ctx.session) return { status: 'invalid' };
        const data = parsed.data;
        const pickup = data.shipping === 'mudan-pickup';
        if (!pickup && data.street.length < 4) return { status: 'invalid' };
        const id: ID = data.orderId;
        const repo = this.connection.getRepository(ctx, Order);
        const locked = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!locked?.active || locked.state !== 'AddingItems') return { status: 'changed' };
        const user = ctx.activeUserId && await this.customers.findOneByUserId(ctx, ctx.activeUserId);
        if (ctx.activeUserId ? !user || String(locked.customerId) !== String(user.id) :
            String(ctx.session.activeOrderId) !== id) {
            return { status: 'changed' };
        }
        const order = await this.orders.findOne(ctx,id);
        if (!order?.lines.length || order.lines.some(l => !l.productVariant.enabled)) return { status: 'stock' };
        const shipping = (await this.orders.getEligibleShippingMethods(ctx,id)).find(m => m.code === data.shipping);
        if (!shipping) return { status: 'changed' };
        if (!user) {
            const guest = await this.config.orderOptions.guestCheckoutStrategy.setCustomerForOrder(ctx, order, {
                emailAddress: data.email, firstName: data.firstName, lastName: data.lastName,
            });
            if (isGraphQlErrorResult(guest)) {
                return { status: guest.errorCode === 'EMAIL_ADDRESS_CONFLICT_ERROR' ? 'signIn' : 'conflict' };
            }
            await this.orders.addCustomerToOrder(ctx,id,guest);
        }
        if (pickup) {
            if (order.shippingAddress?.streetLine1) await this.orders.unsetShippingAddress(ctx,id);
        } else {
            await this.orders.setShippingAddress(ctx,id,{
                fullName: data.firstName + ' ' + data.lastName, streetLine1: data.street,
                city: 'Mogadishu', countryCode: 'SO',
            });
        }
        const result = await this.orders.setShippingMethod(ctx,id,[shipping.id]);
        if (isGraphQlErrorResult(result)) return { status: 'changed' };
        const ready = await placing.run(String(id), () => this.orders.transitionToState(ctx,id,'ArrangingPayment'));
        if (isGraphQlErrorResult(ready)) return { status: 'stock' };
        const refreshed = await this.orders.findOne(ctx,id);
        if (!refreshed || snapshot(refreshed) !== data.review) {
            await this.orders.transitionToState(ctx,id,'AddingItems');
            return { status: 'changed' };
        }
        const paid = await this.orders.addPaymentToOrder(ctx,id,{
            method: data.method, metadata: {scenario: data.scenario},
        });
        if (isGraphQlErrorResult(paid)) {
            await this.orders.transitionToState(ctx,id,'AddingItems');
            return {status: paid.errorCode === 'PAYMENT_DECLINED_ERROR' ? 'decline' :
                paid.errorCode === 'PAYMENT_FAILED_ERROR' ? 'error' : 'changed'};
        }
        if (paid.active || !paid.orderPlacedAt) throw new Error('Incomplete demo placement');
        // Persist only after successful payment, in the same transaction as the receipt.
        await repo.update(id, { customFields: { contactEmail: data.email } });
        await repo.query(freezeLink, [ctx.session.id, ctx.channelId, id, ctx.activeUserId ?? null]);
        if (!user) await repo.query('INSERT INTO mudan_receipt ("orderId","sessionId") VALUES ($1,$2)',[id,ctx.session.id]);
        await this.sessions.unsetActiveOrder(ctx,ctx.session);
        return { status:'placed', code: paid.code };
    }
}

@VendurePlugin({
    imports: [PluginCommonModule], compatibility: '^3.9.0',
    dashboard: './dashboard/index.tsx',
    adminApiExtensions: {
        schema: gql`extend type Order { orderContactEmail: String }`,
        resolvers: [OrderContactResolver],
    },
    shopApiExtensions: {
        schema: gql`
            extend type Order { orderContactEmail: String }
            input DemoOrderInput {
                orderId: ID!, method: String!, scenario: String!, shipping: String!, street: String!,
                firstName: String!, lastName: String!, email: String!, review: String!
            }
            type DemoPlacement { status: String!, code: String }
            extend type Mutation { placeDemoOrder(input: DemoOrderInput!): DemoPlacement! }
        `,
        resolvers: [DemoResolver, OrderContactResolver],
    },
})
export class DemoCheckoutPlugin {}
