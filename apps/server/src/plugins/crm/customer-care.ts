import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow, Ctx, Customer, CustomerService, ForbiddenError, ID, Permission, PermissionDefinition,
    RequestContext, Transaction, TransactionalConnection, UserInputError,
} from '@vendure/core';
import { z } from 'zod';
import { latestChoices } from './preferences';
import { salesSummary } from './sales';

export const readCare = new PermissionDefinition({
    name: 'ReadCustomerCare', description: 'View customer follow-ups and communication choices',
});
export const manageCare = new PermissionDefinition({
    name: 'ManageCustomerCare', description: 'Create and update customer follow-ups',
});

function reference(value: ID) {
    if (!/^[1-9]\d{0,9}$/.test(String(value)) || Number(value) > 2147483647) {
        throw new UserInputError('Invalid reference');
    }
    return Number(value);
}

function text(value: string, limit: number) {
    const trimmed = value.trim();
    if (!trimmed || value.length > limit || value.includes('\0')) throw new UserInputError('Check the text length');
    return trimmed;
}

function date(value?: string) {
    if (!value || !z.iso.date().safeParse(value).success || value < '0001-01-01') {
        throw new UserInputError('Choose a valid date');
    }
    return value;
}

const today = "(statement_timestamp() AT TIME ZONE 'Africa/Mogadishu')::date";
const filters = {
    OPEN: 'f."completedAt" IS NULL',
    TODAY: `f."completedAt" IS NULL AND f."dueDate" = ${today}`,
    OVERDUE: `f."completedAt" IS NULL AND f."dueDate" < ${today}`,
    COMPLETED: 'f."completedAt" IS NOT NULL',
};
type Filter = keyof typeof filters;

@Resolver()
export class CareResolver {
    constructor(private db: TransactionalConnection, private customers: CustomerService) {}

    private staff(ctx: RequestContext, ...permissions: Permission[]) {
        if (!ctx.activeUserId || ctx.apiType !== 'admin' || ctx.session?.apiType !== 'admin' ||
            !ctx.userHasAllPermissions([Permission.ReadCustomer, ...permissions])) throw new ForbiddenError();
        return this.db.getRepository(ctx, Customer);
    }

    private async customer(ctx: RequestContext, id: ID, write = false) {
        const [row] = await this.staff(ctx).query<{ id: number; actor: number }[]>(`
            SELECT c.id, a.id AS actor FROM customer c
            JOIN customer_channels_channel cc ON cc."customerId" = c.id AND cc."channelId" = $2
            JOIN administrator a ON a."userId" = $3 AND a."deletedAt" IS NULL
            WHERE c.id = $1 AND c."deletedAt" IS NULL
            ${write ? 'FOR UPDATE OF c FOR SHARE OF cc, a' : ''}`, [reference(id), ctx.channelId, ctx.activeUserId]);
        if (!row) throw new ForbiddenError();
        return row;
    }

    @Query()
    @Allow(Permission.ReadCustomer)
    async customerOverview(@Ctx() ctx: RequestContext, @Args('customerId') id: ID) {
        const repo = this.staff(ctx);
        const customer = await this.customer(ctx, id);
        const canRead = ctx.userHasPermissions([readCare.Permission]);
        const payments = ctx.userHasPermissions([Permission.ReadOrder]);
        return {
            sales: payments ? (await repo.query(salesSummary, [customer.id, ctx.channelId]))[0] : null,
            choices: canRead ? await latestChoices(repo, ctx.channelId, id) : null,
            next: canRead ? (await this.tasks(ctx, 'OPEN', 0, 1, customer.id))[0] : null,
        };
    }

    @Mutation()
    @Transaction()
    @Allow(Permission.UpdateCustomer)
    async addServiceNote(@Ctx() ctx: RequestContext, @Args() args: { customerId: ID; note: string }) {
        this.staff(ctx, Permission.UpdateCustomer);
        const { id } = await this.customer(ctx, args.customerId, true);
        await this.customers.addNoteToCustomer(ctx, { id, note: text(args.note, 1000), isPublic: false });
        return true;
    }

    private tasks(ctx: RequestContext, filter: Filter, skip: number, take: number, customerId?: number) {
        const repo = this.staff(ctx, readCare.Permission);
        return repo.query(`
            SELECT f.id, f.subject, f."dueDate"::text, f."completedAt", f."createdAt", f."updatedAt",
                c.id AS "customerId", concat_ws(' ', c."firstName", c."lastName") AS customer,
                concat_ws(' ', creator."firstName", creator."lastName") AS creator,
                concat_ws(' ', actor."firstName", actor."lastName") AS actor,
                (f."completedAt" IS NULL AND f."dueDate" < ${today}) AS overdue
            FROM mudan_follow_up f
            JOIN customer_channels_channel cc ON cc."customerId" = f."customerId" AND cc."channelId" = f."channelId"
            JOIN customer c ON c.id = cc."customerId" AND c."deletedAt" IS NULL
            JOIN administrator creator ON creator.id = f."creatorId"
            JOIN administrator actor ON actor.id = f."actorId"
            WHERE f."channelId" = $1 AND ${filters[filter]} ${customerId ? 'AND c.id = $4' : ''}
            ORDER BY f."dueDate", f.id LIMIT $2 OFFSET $3`,
            customerId ? [ctx.channelId, take, skip, customerId] : [ctx.channelId, take, skip]);
    }

    @Query()
    @Allow(readCare.Permission)
    async followUps(@Ctx() ctx: RequestContext, @Args() args: { filter: Filter; skip: number }) {
        if (args.skip < 0) throw new UserInputError('Invalid page');
        const tasks = await this.tasks(ctx, args.filter, args.skip, 11);
        return { items: tasks.slice(0, 10), hasMore: tasks.length > 10 };
    }

    @Mutation()
    @Transaction()
    @Allow(manageCare.Permission)
    async createFollowUp(@Ctx() ctx: RequestContext,
                         @Args() args: { customerId: ID; subject: string; dueDate: string }) {
        const repo = this.staff(ctx, readCare.Permission, manageCare.Permission);
        const { id, actor } = await this.customer(ctx, args.customerId, true);
        const [created] = await repo.query(`
            INSERT INTO mudan_follow_up ("channelId","customerId","creatorId","actorId",subject,"dueDate")
            VALUES ($1,$2,$3,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
            [ctx.channelId, id, actor, text(args.subject, 120).replace(/\s+/g, ' '), date(args.dueDate)]);
        return !!created;
    }

    @Mutation()
    @Transaction()
    @Allow(manageCare.Permission)
    async changeFollowUp(@Ctx() ctx: RequestContext,
                         @Args() args: { id: ID; customerId: ID; action: 'COMPLETE' | 'REOPEN' | 'RESCHEDULE'; dueDate?: string }) {
        const repo = this.staff(ctx, readCare.Permission, manageCare.Permission);
        const { id, actor } = await this.customer(ctx, args.customerId, true);
        const dueDate = args.action === 'RESCHEDULE' ? date(args.dueDate) : null;
        const [result] = await repo.query(`
            WITH changed AS (
                UPDATE mudan_follow_up SET "actorId" = $4, "updatedAt" = clock_timestamp(),
                    "dueDate" = coalesce($5::date,"dueDate"),
                    "completedAt" = CASE WHEN $6 = 'COMPLETE' THEN clock_timestamp() ELSE NULL END
                WHERE id = $1 AND "channelId" = $2 AND "customerId" = $3
                    AND ("completedAt" IS NOT NULL) = ($6 = 'REOPEN')
                    AND ($5::date IS NULL OR "dueDate" <> $5)
                RETURNING id
            ) SELECT EXISTS(SELECT FROM changed) AS updated`,
            [reference(args.id), ctx.channelId, id, actor, dueDate, args.action]);
        return result.updated;
    }
}
