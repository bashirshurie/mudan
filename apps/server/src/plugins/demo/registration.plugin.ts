import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Args, GqlExecutionContext, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow, AuthenticationStrategy, ChannelService, Ctx, Customer, ExternalAuthenticationMethod,
    ForbiddenError, HistoryService, Injector, isGraphQlErrorResult, NativeAuthenticationStrategy,
    Permission, PluginCommonModule, RequestContext, Transaction, TransactionalConnection,
    User, UserInputError, UserService, VendurePlugin,
} from '@vendure/core';
import { internal_getRequestContext } from '@vendure/core/dist/api/common/request-context';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';
import { GraphQLResolveInfo } from 'graphql';
import gql from 'graphql-tag';
import { z } from 'zod';

const strategy = 'privateCustomer';
type Settings = { enabled: boolean; existing?: string; diagnostics?: boolean };

export function privateSettings(env: NodeJS.ProcessEnv): Settings {
    const existing = env.MUDAN_PRIVATE_PENDING_CUSTOMER;
    // NODE_ENV also selects optimized builds for the native classroom launcher.
    const enabled = env.APP_ENV === 'local' && env.MUDAN_PRIVATE_DEMO_REGISTRATION === 'true' &&
        env.MUDAN_LOCAL_LAUNCH === 'server' && env.MUDAN_SITE_MODE === 'local' &&
        /^\d{1,20}$/.test(env.DB_CLUSTER_ID ?? '') &&
        (!existing || existing.split(',').every(pin => /^\d+:\d+:\d+:\d{13}$/.test(pin)));
    return enabled ? { enabled, existing, diagnostics: env.MUDAN_LOGIN_DIAGNOSTICS === '1' } : { enabled: false };
}

function localShop(ctx: RequestContext) {
    return PrivateRegistrationPlugin.settings.enabled && ctx.apiType === 'shop' &&
        ctx.channel.code === '__default_channel__' && ctx.session?.apiType !== 'admin';
}

export function isPrivateSession(ctx: RequestContext) {
    return localShop(ctx) && ctx.session?.apiType === 'shop' &&
        ctx.session.authenticationStrategy === strategy && !!ctx.activeUserId;
}

function eligibleVisitor(ctx: RequestContext) {
    return localShop(ctx) && !ctx.activeUserId && !ctx.session?.user;
}

export function validPhone(value: unknown) {
    return value == null || (typeof value === 'string' && value.length <= 40 && !/[^0-9]/.test(value));
}

// Inspect coerced GraphQL inputs, including literal values, variables and aliased mutations.
// Staff edits and existing records are outside this customer-facing write policy.
@Injectable()
export class ShopPhoneInterceptor implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler) {
        if (context.getType<string>() !== 'graphql') return next.handle();
        const gqlContext = GqlExecutionContext.create(context);
        const info = gqlContext.getInfo<GraphQLResolveInfo>();
        if (info.parentType === info.schema.getMutationType() || info.parentType === info.schema.getQueryType()) {
            const ctx = internal_getRequestContext(gqlContext.getContext().req, context);
            // Vendure sessions survive a restart. Reject a local session if the policy is switched off.
            if (ctx.session?.authenticationStrategy === strategy && !isPrivateSession(ctx)) throw new ForbiddenError();
            // Keep the native guest-to-account linking path out of the private signup flow.
            if (localShop(ctx) && info.fieldName === 'registerCustomerAccount') throw new ForbiddenError();
        }
        if (info.parentType === info.schema.getMutationType() && info.schema.getQueryType()?.getFields().activeCustomer) {
            const args = gqlContext.getArgs();
            for (const input of Object.values(args)) {
                if (input && typeof input === 'object' && 'phoneNumber' in input && !validPhone(input.phoneNumber)) {
                    const language = gqlContext.getContext().req?.query?.languageCode;
                    throw new UserInputError(language === 'so' ? 'Geli tirooyin keliya (0–9).' : 'Use digits only (0–9).');
                }
            }
        }
        return next.handle();
    }
}

const profile = z.strictObject({
    emailAddress: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    firstName: z.string().trim().min(1).max(60),
    lastName: z.string().trim().min(1).max(60),
    phoneNumber: z.string().refine(validPhone).optional(),
    password: z.string().min(8).max(128),
});

// Never resolve an identity by email here. The local credential belongs to one user and customer.
async function enroll(db: TransactionalConnection, ctx: RequestContext, user: User, customer: Customer) {
    const method = await db.getRepository(ctx, ExternalAuthenticationMethod).save(
        new ExternalAuthenticationMethod({ user, strategy, externalIdentifier: String(customer.id) }),
    );
    user.authenticationMethods.push(method);
}

type Credentials = { username: string; password: string };

export class PrivateCustomerStrategy implements AuthenticationStrategy<Credentials> {
    readonly name = strategy;
    private db!: TransactionalConnection;
    constructor(private native: NativeAuthenticationStrategy) {}

    init(injector: Injector) {
        this.db = injector.get(TransactionalConnection);
    }

    defineInputType() {
        return gql`input PrivateCustomerInput { username: String!, password: String! }`;
    }

    async authenticate(ctx: RequestContext, data: Credentials) {
        if (!eligibleVisitor(ctx)) return false;
        // Use the installed strategy for the complete password check, including missing credentials.
        const match = await this.native.authenticate(ctx, data);
        if (!match || match.verified) return false;
        const repo = this.db.getRepository(ctx, User);
        const user = await repo.findOne({
            where: { id: match.id }, relations: { roles: { channels: true }, authenticationMethods: true },
            lock: { mode: 'pessimistic_write', tables: ['user'] },
        });
        if (!user || user.deletedAt || user.verified || user.roles.length !== 1 ||
            user.roles[0].code !== '__customer_role__' || user.identifier !== data.username.trim().toLowerCase()) return false;
        const native = user.getNativeAuthenticationMethod(false);
        if (!native || native.identifier !== user.identifier || !native.verificationToken) return false;
        const [owner] = await repo.query(`
            SELECT c.id FROM customer c
            JOIN customer_channels_channel cc ON cc."customerId" = c.id AND cc."channelId" = $2
            WHERE c."userId" = $1 AND c."emailAddress" = $3 AND c."deletedAt" IS NULL
              AND NOT EXISTS (SELECT FROM administrator WHERE "userId" = $1 OR lower("emailAddress") = $3)
              AND NOT EXISTS (SELECT FROM "user" WHERE lower(identifier) = $3 AND id <> $1)
              AND NOT EXISTS (SELECT FROM customer WHERE ("userId" = $1 OR lower("emailAddress") = $3) AND id <> c.id)
              AND NOT EXISTS (SELECT FROM customer_channels_channel WHERE "customerId" = c.id AND "channelId" <> $2)
        `, [user.id, ctx.channelId, user.identifier]);
        if (!owner) return false;
        const methods = user.authenticationMethods;
        const linked = methods.find(m => m instanceof ExternalAuthenticationMethod &&
            m.strategy === strategy && m.externalIdentifier === String(owner.id));
        if (linked) return methods.length === 2 ? user : false;

        // Only explicitly reviewed signups may enroll, after proving the original password.
        const pin = [user.id, owner.id, native.id, user.createdAt.getTime()].join(':');
        const { existing, diagnostics } = PrivateRegistrationPlugin.settings;
        const reviewed = existing?.split(',') ?? [];
        if (diagnostics) {
            console.info('[shop-login] native-proof-and-identity', true);
            console.info('[shop-login] prior-policy-match', pin === reviewed[0]);
            console.info('[shop-login] reviewed', reviewed.includes(pin));
        }
        if (methods.length !== 1 || user.lastLogin || !reviewed.includes(pin)) return false;
        const [clean] = await repo.query(`
            SELECT 1 FROM customer c WHERE c.id = $1
              AND abs(extract(epoch FROM (c."createdAt" - $2::timestamp))) < 5
              AND NOT EXISTS (SELECT FROM "order" WHERE "customerId" = $1)
              AND NOT EXISTS (SELECT FROM address WHERE "customerId" = $1)
              AND (SELECT count(*) FROM history_entry WHERE "customerId" = $1) = 1
              AND EXISTS (SELECT FROM history_entry WHERE "customerId" = $1
                  AND type = 'CUSTOMER_REGISTERED' AND "administratorId" IS NULL)
        `, [owner.id, user.createdAt]);
        if (!clean) return false;
        await enroll(this.db, ctx, user, owner);
        return user;
    }
}

@Resolver()
export class PrivateRegistration {
    constructor(private connection: TransactionalConnection, private users: UserService,
                private channels: ChannelService, private history: HistoryService) {}

    @Query()
    @Allow(Permission.Public)
    privateCustomerRegistration(@Ctx() ctx: RequestContext) {
        return eligibleVisitor(ctx);
    }

    @Mutation()
    @Transaction()
    @Allow(Permission.Public)
    async createDemoCustomer(@Ctx() ctx: RequestContext, @Args('input') input: unknown) {
        if (!eligibleVisitor(ctx)) throw new ForbiddenError();
        const parsed = profile.safeParse(input);
        if (!parsed.success) throw new UserInputError('Invalid registration details.');
        const {password, ...details} = parsed.data;
        const repo = this.connection.getRepository(ctx, Customer);
        // Serialize the absence check with guest checkout and other writers, including mixed-case addresses.
        await repo.query('LOCK TABLE customer, "user", administrator IN SHARE ROW EXCLUSIVE MODE');
        const [taken] = await repo.query(`
            SELECT 1 WHERE EXISTS (SELECT FROM customer WHERE lower(trim("emailAddress")) = $1)
                OR EXISTS (SELECT FROM "user" WHERE lower(trim(identifier)) = $1)
                OR EXISTS (SELECT FROM administrator WHERE lower(trim("emailAddress")) = $1)
                OR EXISTS (SELECT FROM authentication_method WHERE lower(trim("pendingIdentifier")) = $1)
        `, [details.emailAddress]);
        if (taken) return false;
        // CustomerService.create(password) verifies immediately. The lower-level Vendure service
        // validates and hashes the password while leaving verification pending. No mail is dispatched.
        const user = await this.users.createCustomerUser(ctx, details.emailAddress, password);
        if (isGraphQlErrorResult(user) || user.verified) throw new UserInputError('Invalid registration details.');
        const customer = new Customer({ ...details, user });
        await this.channels.assignToCurrentChannel(customer, ctx);
        await repo.save(customer);
        await enroll(this.connection, ctx, user, customer);
        await this.history.createHistoryEntryForCustomer({
            ctx, customerId: customer.id, type: HistoryEntryType.CUSTOMER_REGISTERED, data: { strategy },
        });
        return true;
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    providers: [{provide: APP_INTERCEPTOR, useClass: ShopPhoneInterceptor}],
    shopApiExtensions: {
        schema: gql`
            extend type Query { privateCustomerRegistration: Boolean! }
            extend type Mutation { createDemoCustomer(input: JSON!): Boolean! }
        `,
        resolvers: [PrivateRegistration],
    },
    compatibility: '^3.9.0',
})
export class PrivateRegistrationPlugin {
    static settings: Settings = {enabled: false};
    static init(options: Settings) {
        this.settings = options;
        return PrivateRegistrationPlugin;
    }
}
