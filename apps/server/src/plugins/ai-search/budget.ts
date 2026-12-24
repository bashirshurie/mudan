import { Inject, Injectable } from '@nestjs/common';
import {
    Channel,
    RequestContext,
    SettingsStoreService,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { defaults, Intent, searchHints, Settings } from './intent';
import { configured, generate, model, Options, signals } from './provider';

export const optionsToken = Symbol('MUDAN shopping options');
export const configKey = 'mudanAi.configuration';
const budgetKey = 'mudanAi.budget',
    statsKey = 'mudanAi.usage';
export type Budget = { attempts: number[]; busyUntil: number; cooldown: number };
type Stats = {
    local: number;
    live: number;
    empty: number;
    attempts: number;
    tokens: number;
    last: string;
    model: string;
    reasons: Record<string, number>;
    latency: Record<string, number>;
};
function fresh(): Stats {
    return {
        local: 0,
        live: 0,
        empty: 0,
        attempts: 0,
        tokens: 0,
        last: 'untested',
        model,
        reasons: {},
        latency: {},
    };
}
export function usage(b: Budget, now: number) {
    const day = b.attempts.filter((t) => t > now - 86400000);
    return { minute: day.filter((t) => t > now - 60000).length, day: day.length };
}
export function reserve(b: Budget, config: Settings, now: number) {
    b.attempts = b.attempts.filter((t) => t > now - 86400000);
    const counts = usage(b, now);
    if (counts.day >= Math.min(config.day, 40)) return 'daily';
    if (counts.minute >= Math.min(config.minute, 5)) return 'minute';
    if (b.busyUntil > now) return 'busy';
    if (b.cooldown > now) return 'cooldown';
    b.busyUntil = now + 20000;
    b.attempts.push(now);
    return 'reserved';
}

@Injectable()
export class BudgetService {
    private sessions = new Map<string, number>();
    constructor(
        private db: TransactionalConnection,
        private store: SettingsStoreService,
        @Inject(optionsToken) readonly options: Options,
    ) {}
    async config(ctx: RequestContext) {
        return ((await this.store.get(ctx, configKey)) as Settings | undefined) ?? defaults;
    }
    private async state(ctx: RequestContext) {
        const entries = await this.store.getMany(ctx, [budgetKey, statsKey]);
        const budget = (entries[budgetKey] as Budget) ?? { attempts: [], busyUntil: 0, cooldown: 0 };
        const stats = (entries[statsKey] as Stats) ?? fresh();
        return { budget, stats };
    }
    async report(ctx: RequestContext) {
        const { budget, stats } = await this.state(ctx);
        return { model, configured: configured(this.options), usage: usage(budget, Date.now()), stats };
    }
    private async write(ctx: RequestContext, key: string, value: object) {
        if (!(await this.store.set(ctx, key, value)).result)
            throw new UserInputError('Could not save shopping settings.');
    }
    // One transaction-scoped PostgreSQL lock across channels. Never hold it during HTTPS.
    private locked<T>(ctx: RequestContext, run: (tx: RequestContext, b: Budget, s: Stats) => Promise<T>) {
        return this.db.withTransaction(ctx, async (tx) => {
            await this.db.getRepository(tx, Channel).query('SELECT pg_advisory_xact_lock(179808, 8)');
            const { budget, stats } = await this.state(tx);
            return run(tx, budget, stats);
        });
    }
    async save(ctx: RequestContext, value: Settings) {
        return this.locked(ctx, async (tx) => {
            if ((await this.config(tx)).revision !== value.revision)
                throw new UserInputError('Refresh before saving.');
            if (value.external && !configured(this.options))
                throw new UserInputError('Confirm free tier in the server configuration first.');
            await this.write(tx, configKey, { ...value, revision: value.revision + 1 });
            return true;
        });
    }
    async record(ctx: RequestContext, reason: string, empty: boolean) {
        await this.locked(ctx, async (tx, _, stats) => {
            if (reason !== 'live') stats.local++;
            if (empty) stats.empty++;
            stats.reasons[reason] = (stats.reasons[reason] ?? 0) + 1;
            await this.write(tx, statsKey, stats);
        });
    }
    async refine(ctx: RequestContext, intent: Intent, mode: 'chat' | 'search' | 'test', external: boolean) {
        if (!external || !configured(this.options)) return 'local';
        if (!intent.safe) return 'private';
        const approved = signals(intent, ctx.languageCode === 'so');
        if (!approved) return 'local';
        if (mode === 'search' && !searchHints.some((hint) => hint === approved.preference)) return 'local';
        // A missing Vendure session shares one conservative guest window. No identifiers persisted.
        const key = ctx.session?.id?.toString() ?? 'guest';
        const result = await this.locked(ctx, async (tx, b, s) => {
            const config = await this.config(tx);
            if (!config.external || (mode !== 'test' && !config[mode === 'chat' ? 'assistant' : 'search']))
                return 'local';
            const now = Date.now();
            for (const [session, expires] of this.sessions) if (expires <= now) this.sessions.delete(session);
            if (this.sessions.has(key)) return 'frequency';
            const decision = reserve(b, config, now);
            if (decision !== 'reserved') return decision;
            this.sessions.set(key, now + 12000);
            s.attempts++;
            await this.write(tx, budgetKey, b);
            await this.write(tx, statsKey, s);
            return 'reserved';
        });
        if (result !== 'reserved') return result;
        const start = Date.now();
        const out = await generate(this.options, intent, ctx.languageCode === 'so');
        const goal = out.reason === 'live' ? out.goal : undefined;
        // Only chat can display a comparison. The search page supports ordering alone.
        const applied = goal === 'unclear' || (goal === 'compare' && mode === 'search') ? undefined : goal;
        const reason = out.reason === 'live' && !applied ? 'unclear' : out.reason;
        await this.locked(ctx, async (tx, b, s) => {
            const elapsed = Date.now() - start;
            const band = elapsed < 2000 ? 'fast' : elapsed < 6000 ? 'medium' : 'slow';
            s.latency[band] = (s.latency[band] ?? 0) + 1;
            s.last = reason;
            b.busyUntil = 0;
            if (out.reason === 'live') {
                s.tokens += out.tokens;
                if (applied) s.live++;
            } else b.cooldown = Date.now() + (['quota', 'auth', 'model'].includes(out.reason) ? 300000 : 60000);
            await this.write(tx, budgetKey, b);
            await this.write(tx, statsKey, s);
        });
        if (applied) {
            intent.cue = applied;
            if (applied !== 'compare') {
                const order = { value: 'price-asc', premium: 'price-desc', recent: 'newest' } as const;
                intent.filters.sort ??= order[applied];
            }
        }
        return reason;
    }
}
