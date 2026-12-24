import { useEffect, useState } from 'react';
import {
    api,
    defineDashboardExtension,
    useAuth,
    useChannel,
    usePermissions,
} from '../../homepage/dashboard/host.js';
import './ai.css';

type Copy = { welcome: string; prompts: string[]; faq: { question: string; answer: string }[] };
type Settings = {
    revision: number;
    assistant: boolean;
    search: boolean;
    external: boolean;
    minute: number;
    day: number;
    en: Copy;
    so: Copy;
    synonyms: { alias: string; target: string }[];
};
type Workspace = {
    settings: Settings;
    channel: string;
    configured: boolean;
    model: string;
    usage: { minute: number; day: number };
    stats: {
        local: number;
        live: number;
        empty: number;
        attempts: number;
        tokens: number;
        last: string;
        reasons: Record<string, number>;
        latency: Record<string, number>;
    };
};
const access = ['ReadCatalog', 'ReadAiSearch'];
const targets =
    'abayas jackets garbasaar black merlot ivory espresso mocha navy camel olive almond mist rose'.split(' ');

function WorkspacePage({ channel, edit }: { channel: string; edit: boolean }) {
    const [data, show] = useState<Workspace>();
    const [draft, set] = useState<Settings>();
    const [notice, notify] = useState('');
    const [locale, language] = useState<'en' | 'so'>('en');
    const [refresh, reload] = useState(0);
    const [busy, wait] = useState(false);
    useEffect(() => {
        let active = true;
        api.query<{ aiWorkspace: Workspace }>('query AiSearch { aiWorkspace }')
            .then(({ aiWorkspace: w }) => {
                if (w.channel !== channel) throw Error();
                if (active) {
                    show(w);
                    set(w.settings);
                    wait(false);
                }
            })
            .catch(() => {
                if (active) {
                    show(undefined);
                    notify('Check channel access and refresh.');
                    wait(false);
                }
            });
        return () => {
            active = false;
        };
    }, [channel, refresh]);
    if (!data || !draft) return <p role="status">{notice || 'Loading AI & Search…'}</p>;
    const { stats, configured, model, usage } = data;
    const copy = draft[locale];
    const update = (value: Partial<Settings>) => {
        set({ ...draft, ...value });
        notify('Unsaved changes');
    };
    const write = (value: Partial<Copy>) => update({ [locale]: { ...copy, ...value } });
    async function submit(test = false) {
        if (!edit || busy) return;
        wait(true);
        notify(test ? 'Checking one sample…' : 'Saving…');
        try {
            if (test) {
                const result = (await api.mutate(
                    'mutation TestAi($channel:String!){testAiSearch(channel:$channel)}',
                    { channel },
                )) as { testAiSearch: { reason: string; goal: string | null; matchingProducts: number } };
                notify(
                    'Sample · ' +
                        result.testAiSearch.reason +
                        (result.testAiSearch.goal ? ' · ' + result.testAiSearch.goal : '') +
                        ' · ' +
                        result.testAiSearch.matchingProducts +
                        ' matching styles',
                );
            } else {
                await api.mutate('mutation UpdateAi($input:JSON!){saveAiSearch(input:$input)}', {
                    input: { channel, settings: draft },
                });
                notify('Settings saved');
            }
            reload((v) => v + 1);
        } catch {
            notify(
                test
                    ? 'Check unavailable. Review access and provider status.'
                    : 'Could not save. Check limits, plain text, FAQ topics and unique aliases. Refresh if another editor saved.',
            );
            wait(false);
        }
    }
    const reasons = Object.entries(stats.reasons)
        .map(([r, n]) => r + ' ' + n)
        .join(' · ');
    return (
        <div className="mudan-ai">
            <header>
                <div>
                    <small>MARKETING</small>
                    <h1>AI &amp; Search</h1>
                </div>
                <span role="status">{notice || (!edit ? 'Read only' : '')}</span>
                {edit && (
                    <button className="ai-save" disabled={busy} onClick={() => submit()}>
                        Save settings
                    </button>
                )}
            </header>
            <section className="ai-numbers">
                {[
                    ['Local answers', stats.local],
                    ['Gemini interpretations', stats.live],
                    ['No matches', stats.empty],
                    ['Last minute', usage.minute + ' / ' + data.settings.minute],
                    ['Rolling 24 hours', usage.day + ' / ' + data.settings.day],
                ].map(([title, n]) => (
                    <div key={title}>
                        <small>{title}</small>
                        <strong>{n}</strong>
                    </div>
                ))}
            </section>
            <div className="ai-columns">
                <div>
                    <section>
                        <h2>Shopping tools</h2>
                        <fieldset disabled={!edit || busy}>
                            {(['assistant', 'search', 'external'] as const).map((key, i) => (
                                <label className="ai-flex" key={key}>
                                    {['Shopping assistant', 'Intelligent search', 'Gemini Free Tier'][i]}
                                    <input
                                        type="checkbox"
                                        checked={draft[key]}
                                        disabled={key === 'external' && !configured && !draft.external}
                                        onChange={(e) => update({ [key]: e.target.checked })}
                                    />
                                </label>
                            ))}
                            <div className="ai-flex">
                                {(['minute', 'day'] as const).map((key) => (
                                    <label key={key}>
                                        {key === 'minute' ? 'Per minute · max 5' : 'Per 24 h · max 40'}
                                        <input
                                            type="number"
                                            min={0}
                                            max={key === 'minute' ? 5 : 40}
                                            value={draft[key]}
                                            onChange={(e) => update({ [key]: Number(e.target.value) })}
                                        />
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <p>
                            Limits apply to the shared request budget. Zero pauses requests. Native search stays
                            on.
                        </p>
                    </section>
                    <section>
                        <h2>Provider</h2>
                        <b>
                            {configured ? 'Configured' : 'Unconfigured'} ·{' '}
                            {data.settings.external && configured ? 'Opt-in' : 'Local only'}
                        </b>
                        <p>
                            {model} · Last check or request · {stats.last}
                        </p>
                        <p>
                            {stats.attempts} attempts · {stats.tokens} reported tokens
                        </p>
                        <p>Channel outcomes · {reasons || 'No activity'}</p>
                        <p>
                            Latency · {stats.latency.fast || 0} under 2 s · {stats.latency.medium || 0} 2–6 s ·{' '}
                            {stats.latency.slow || 0} over 6 s
                        </p>
                        <button
                            disabled={
                                !edit || busy || !configured || !data.settings.external || draft !== data.settings
                            }
                            onClick={() => submit(true)}
                        >
                            Test Gemini · counts as 1 request
                        </button>
                        {!configured && (
                            <p>
                                Confirm an unbilled project and quota in the private server configuration first.
                            </p>
                        )}
                    </section>
                </div>
                <div>
                    <section>
                        <div className="ai-flex">
                            <h2>Shopper messages</h2>
                            <select
                                aria-label="Language"
                                value={locale}
                                onChange={(e) => language(e.target.value as 'en' | 'so')}
                            >
                                <option value="en">English</option>
                                <option value="so">Somali</option>
                            </select>
                        </div>
                        <fieldset disabled={!edit || busy} lang={locale}>
                            <label>
                                Welcome
                                <textarea
                                    maxLength={150}
                                    rows={2}
                                    value={copy.welcome}
                                    onChange={(e) => write({ welcome: e.target.value })}
                                />
                            </label>
                            <h3>Suggested questions</h3>
                            {copy.prompts.map((v, i) => (
                                <div className="ai-flex" key={i}>
                                    <input
                                        aria-label={'Question ' + (i + 1)}
                                        value={v}
                                        maxLength={92}
                                        onChange={(e) =>
                                            write({
                                                prompts: copy.prompts.map((p, j) =>
                                                    i === j ? e.target.value : p,
                                                ),
                                            })
                                        }
                                    />
                                    <button
                                        disabled={copy.prompts.length === 1}
                                        aria-label={'Remove question ' + (i + 1)}
                                        onClick={() => write({ prompts: copy.prompts.filter((_, j) => i !== j) })}
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                            {copy.prompts.length < 4 && (
                                <button onClick={() => write({ prompts: [...copy.prompts, ''] })}>
                                    Add question
                                </button>
                            )}
                            <h3>Approved FAQ</h3>
                            <p>
                                Use public, non-policy facts only. Commerce and delivery answers come from the
                                store.
                            </p>
                            {copy.faq.map((entry, i) => (
                                <div key={i}>
                                    {(['question', 'answer'] as const).map((k) => (
                                        <input
                                            key={k}
                                            maxLength={k === 'question' ? 80 : 240}
                                            placeholder={k}
                                            aria-label={'FAQ ' + k + ' ' + (i + 1)}
                                            value={entry[k]}
                                            onChange={(e) =>
                                                write({
                                                    faq: copy.faq.map((v, j) =>
                                                        i === j ? { ...v, [k]: e.target.value } : v,
                                                    ),
                                                })
                                            }
                                        />
                                    ))}
                                    <button onClick={() => write({ faq: copy.faq.filter((_, j) => i !== j) })}>
                                        Remove FAQ
                                    </button>
                                </div>
                            ))}
                            {copy.faq.length < 5 && (
                                <button
                                    onClick={() => write({ faq: [...copy.faq, { question: '', answer: '' }] })}
                                >
                                    Add FAQ
                                </button>
                            )}
                        </fieldset>
                    </section>
                    <section>
                        <h2>Search synonyms</h2>
                        <p>Use one new lowercase word, 3–22 letters. Applies to both languages.</p>
                        <fieldset disabled={!edit || busy}>
                            {draft.synonyms.map((v, i) => (
                                <div className="ai-flex" key={i}>
                                    <input
                                        aria-label={'Alias ' + (i + 1)}
                                        maxLength={22}
                                        value={v.alias}
                                        onChange={(e) =>
                                            update({
                                                synonyms: draft.synonyms.map((a, j) =>
                                                    i === j ? { ...a, alias: e.target.value } : a,
                                                ),
                                            })
                                        }
                                    />
                                    <select
                                        aria-label={'Meaning ' + (i + 1)}
                                        value={v.target}
                                        onChange={(e) =>
                                            update({
                                                synonyms: draft.synonyms.map((a, j) =>
                                                    i === j ? { ...a, target: e.target.value } : a,
                                                ),
                                            })
                                        }
                                    >
                                        {targets.map((k) => (
                                            <option key={k}>{k}</option>
                                        ))}
                                    </select>
                                    <button
                                        aria-label="Remove synonym"
                                        onClick={() =>
                                            update({ synonyms: draft.synonyms.filter((_, j) => i !== j) })
                                        }
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                            {draft.synonyms.length < 16 && (
                                <button
                                    onClick={() =>
                                        update({ synonyms: [...draft.synonyms, { alias: '', target: 'abayas' }] })
                                    }
                                >
                                    Add synonym
                                </button>
                            )}
                        </fieldset>
                    </section>
                </div>
            </div>
        </div>
    );
}
function AiSearch() {
    const { activeChannel } = useChannel();
    const { user, isAuthenticated, status } = useAuth();
    const { hasPermissions } = usePermissions();
    if (status === 'initial' || status === 'verifying') return null;
    if (!user || !isAuthenticated || !activeChannel || !access.every((p) => hasPermissions([p])))
        return <p>AI &amp; Search unavailable in this channel.</p>;
    return (
        <WorkspacePage
            key={user.id + '-' + activeChannel.id}
            channel={activeChannel.id}
            edit={hasPermissions(['ManageAiSearch'])}
        />
    );
}
defineDashboardExtension({
    routes: [
        {
            path: '/ai-search',
            component: AiSearch,
            navMenuItem: {
                sectionId: 'marketing',
                id: 'mudan-ai-search',
                title: 'AI & Search',
                requiresPermission: 'ReadAiSearch',
                isVisible: (ctx) => access.every((p) => ctx.hasPermissions([p])),
            },
        },
    ],
});
