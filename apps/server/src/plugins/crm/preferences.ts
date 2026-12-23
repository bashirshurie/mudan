import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Customer, ForbiddenError, ID, Permission, RequestContext,
    Transaction, TransactionalConnection, UserInputError } from '@vendure/core';
import { createHmac } from 'node:crypto';
import type { Repository } from 'typeorm';

const media = ['email', 'whatsapp'] as const;
type Medium = typeof media[number];
type Changes = Partial<Record<Medium, boolean | null>>;
type Contact = { id: number; emailAddress: string; phoneNumber: string | null };
const notice = 'discounts-v1';

export async function latestChoices(repo: Pick<Repository<Customer>, 'query'>, channel: ID, customer: ID) {
    // Two index seeks, independent of the number of historical transitions.
    return repo.query<Choice[]>(`
        SELECT m.medium, last."after" AS choice, last."createdAt" AS "changedAt"
        FROM (VALUES ('email'), ('whatsapp')) m(medium)
        LEFT JOIN LATERAL (
            SELECT "after", "createdAt" FROM mudan_preference_event
            WHERE "channelId" = $1 AND "customerId" = $2 AND medium = m.medium
            ORDER BY id DESC LIMIT 1
        ) last ON true`, [channel, customer]);
}

type Choice = { medium: Medium; choice: boolean | null; changedAt: Date | null };

export function available(contact: Pick<Contact, 'emailAddress' | 'phoneNumber'>, medium: Medium) {
    if (medium === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.emailAddress);
    return /^\+?[1-9]\d{7,14}$/.test((contact.phoneNumber ?? '').replace(/[\s().-]/g, ''));
}

@Resolver()
export class PreferenceResolver {
    constructor(private db: TransactionalConnection) {}

    @Query()
    @Allow(Permission.Authenticated)
    myCommunicationPreferences(@Ctx() ctx: RequestContext) {
        return this.preferences(ctx);
    }

    @Mutation()
    @Transaction()
    @Allow(Permission.Authenticated)
    saveCommunicationPreferences(@Ctx() ctx: RequestContext, @Args() args: Changes & { revision: string }) {
        return this.preferences(ctx, args);
    }

    private async preferences(ctx: RequestContext, changes?: Changes & { revision: string }) {
        if (!ctx.activeUserId || ctx.apiType !== 'shop' || ctx.session?.apiType !== 'shop' || !ctx.session.token) {
            throw new ForbiddenError();
        }
        const repo = this.db.getRepository(ctx, Customer);
        const [owner] = await repo.query<Contact[]>(`
            SELECT c.id, c."emailAddress", c."phoneNumber"
            FROM customer c JOIN "user" u ON u.id = c."userId"
            JOIN customer_channels_channel cc ON cc."customerId" = c.id
            JOIN session s ON s."userId" = u.id AND s.id = $3 AND s."apiType" = 'shop'
            WHERE u.id = $1 AND cc."channelId" = $2 AND s."activeChannelId" = $2
                AND u.verified AND u."deletedAt" IS NULL AND c."deletedAt" IS NULL
                AND NOT s.invalidated AND s.expires > now()
            ${changes ? 'FOR UPDATE OF c FOR SHARE OF cc, u, s' : ''}`,
            [ctx.activeUserId, ctx.channelId, ctx.session.id]);
        if (!owner) throw new ForbiddenError();

        // A stale form cannot silently authorize a different account, contact or notice.
        // Only this opaque session-bound value goes to the browser.
        const revision = createHmac('sha256', ctx.session.token)
            .update(JSON.stringify([notice, ctx.channelId, owner])).digest('hex');
        if (changes && changes.revision !== revision) throw new UserInputError('Refresh your profile');
        const choices = await latestChoices(repo, ctx.channelId, owner.id);
        for (const entry of choices) {
            const next = changes?.[entry.medium];
            if (next == null || next === entry.choice) continue;
            if (next && !available(owner, entry.medium)) throw new UserInputError('Update your profile first');
            const [event] = await repo.query<{ createdAt: Date }[]>(`
                INSERT INTO mudan_preference_event
                    ("customerId","channelId",medium,"before","after","actorId",source,"noticeVersion")
                VALUES ($1,$2,$3,$4,$5,$6,'profile',$7) RETURNING "createdAt"`,
                [owner.id, ctx.channelId, entry.medium, entry.choice, next, ctx.activeUserId, notice]);
            entry.choice = next;
            entry.changedAt = event.createdAt;
        }
        return { revision, choices: choices.map(row => ({ ...row, available: available(owner, row.medium) })) };
    }
}
