import { useEffect, useState } from 'react';
import {
    api,
    defineDashboardExtension,
    Link,
    useAuth,
    useChannel,
    usePermissions,
} from '../../homepage/dashboard/host.js';
import { blank, Campaign, creative, Data, local, media, Scope, segments, stamp, workspace } from './model';
import { Insights } from './insights';
import './campaigns.css';

const access = ['ReadCampaign', 'ReadCatalog', 'ReadPromotion'];
function Preview({ item, data }: { item: Campaign; data: Data }) {
    const [locale, setLocale] = useState<'en' | 'so'>('en');
    const [format, setFormat] = useState(item.medium);
    const [notice, setNotice] = useState('');
    const text = item[locale];
    const image = data.images.find((i) => i.id === item.assetId);
    const deal = data.deals.find((p) => p.id === item.promotionId);
    const coupon = item.publicCoupon && deal?.status === 'Active' ? deal.couponCode : undefined;
    const ad = creative(item, locale, coupon);
    const copy = async (value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setNotice('Copied.');
        } catch {
            setNotice('Select and copy the text manually.');
        }
    };
    return (
        <section className="mc-preview">
            <div className="mc-row">
                <h2>Local preview</h2>
                {(['en', 'so'] as const).map((l) => (
                    <button key={l} aria-pressed={locale === l} onClick={() => setLocale(l)}>
                        {l === 'en' ? 'English' : 'Somali'}
                    </button>
                ))}
            </div>
            <article lang={locale}>
                {image && <img src={'http://127.0.0.1:3000/assets/' + image.preview} alt="" />}
                <div>
                    <small>M U D A N</small>
                    <h3>{text.title || '…'}</h3>
                    <p>{text.message}</p>
                    {coupon && <strong>{coupon}</strong>}
                    <b>{text.cta} →</b>
                </div>
            </article>
            <p>Simulation only · Links work locally while active. Vendure checks coupon eligibility at checkout.</p>
            {ad ? (
                <>
                    <label>
                        Campaign URL
                        <input readOnly value={ad.link} onFocus={(e) => e.target.select()} />
                    </label>
                    <div className="mc-row">
                        <button onClick={() => copy(ad.link)}>Copy link</button>
                        {item.status === 'Active' && (
                            <a href={ad.link} target="_blank" rel="noreferrer">
                                Open live page ↗
                            </a>
                        )}
                    </div>
                    <label>
                        Creative format
                        <select value={format} onChange={(e) => setFormat(e.target.value)}>
                            {Object.entries(media).map(([key, title]) => (
                                <option key={key} value={key}>
                                    {title}
                                </option>
                            ))}
                        </select>
                    </label>
                    <textarea
                        aria-label="Simulated creative"
                        readOnly
                        rows={5}
                        value={ad.copy[format as keyof typeof ad.copy]}
                    />
                    <div className="mc-row">
                        <button onClick={() => copy(ad.copy[format as keyof typeof ad.copy])}>Copy creative</button>
                        <span role="status">{notice}</span>
                    </div>
                    <p>The URL uses the campaign medium, {media[item.medium]}, for every draft format.</p>
                </>
            ) : (
                <p>Enter a lowercase slug to generate links.</p>
            )}
        </section>
    );
}

function Editor({
    scope,
    data,
    initial,
    done,
}: {
    scope: Scope;
    data: Data;
    initial: Campaign;
    done: (id?: string) => void;
}) {
    const [item, setItem] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const change = (patch: Partial<Campaign>) => setItem({ ...item, ...patch });
    const deal = data.deals.find((p) => p.id === item.promotionId);
    const editable = scope.manage && initial.mode !== 'Archived';
    async function save(mode: string) {
        if (
            mode === 'Archived' &&
            !window.confirm(
                'Archive this saved campaign permanently? History stays available. Unsaved edits will be discarded.',
            )
        )
            return;
        const input = { ...(mode === 'Archived' ? initial : item), mode };
        delete input.status;
        setError('');
        setBusy(true);
        try {
            const result = (await api.mutate(
                'mutation SaveCampaign($input:CampaignInput!){saveCampaign(input:$input)}',
                { input },
            )) as { saveCampaign: string };
            done(result.saveCampaign);
        } catch (err) {
            setError(err instanceof Error ? err.message.split('\n')[0].slice(0, 180) : 'Check fields and permissions.');
        } finally {
            setBusy(false);
        }
    }
    return (
        <>
            <div className="mc-row">
                <button disabled={busy} onClick={() => done()}>
                    ← Campaigns
                </button>
                <h2>{initial.name || 'New campaign'}</h2>
                <span className="mc-status" data-state={initial.status}>
                    {initial.status || 'Draft'}
                </span>
                {!editable && <small>Read only</small>}
            </div>
            <div className="mc-columns">
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
                        void save(button?.value || item.mode);
                    }}
                >
                    <fieldset disabled={busy || !editable}>
                        <legend>Campaign details</legend>
                        <div className="mc-pair">
                            <label>
                                Name
                                <input
                                    required
                                    maxLength={100}
                                    value={item.name}
                                    onChange={(e) => change({ name: e.target.value })}
                                />
                            </label>
                            <label>
                                Permanent slug
                                <input
                                    readOnly={!!item.id}
                                    required
                                    maxLength={80}
                                    pattern="[a-z0-9]+(-[a-z0-9]+)*"
                                    placeholder="spring-edit"
                                    value={item.slug}
                                    onChange={(e) => change({ slug: e.target.value })}
                                />
                            </label>
                        </div>
                        <label>
                            Objective
                            <input
                                required
                                maxLength={250}
                                value={item.objective}
                                onChange={(e) => change({ objective: e.target.value })}
                            />
                        </label>
                        <div className="mc-pair">
                            <label>
                                Intended audience
                                <select value={item.audience} onChange={(e) => change({ audience: e.target.value })}>
                                    {Object.entries(segments).map(([k, v]) => (
                                        <option key={k} value={k}>
                                            {v}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Medium
                                <select value={item.medium} onChange={(e) => change({ medium: e.target.value })}>
                                    {Object.entries(media).map(([k, v]) => (
                                        <option key={k} value={k}>
                                            {v}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {(['startsAt', 'endsAt'] as const).map((k) => (
                                <label key={k}>
                                    {k === 'startsAt' ? 'Start' : 'End'} · Mogadishu
                                    <input
                                        required
                                        type="datetime-local"
                                        min="1970-01-01T00:00"
                                        max="9999-12-31T23:59"
                                        value={item[k] ? local(item[k]) : ''}
                                        onChange={(e) =>
                                            change({
                                                [k]: e.target.value
                                                    ? new Date(e.target.value + ':00+03:00').toISOString()
                                                    : '',
                                            })
                                        }
                                    />
                                </label>
                            ))}
                        </div>
                        <div className="mc-pair">
                            {(['en', 'so'] as const).map((l) => (
                                <div key={l} className="mc-stack">
                                    <h2>{l === 'en' ? 'English' : 'Somali'}</h2>
                                    <label>
                                        Headline
                                        <input
                                            lang={l}
                                            required
                                            maxLength={100}
                                            value={item[l].title}
                                            onChange={(e) => change({ [l]: { ...item[l], title: e.target.value } })}
                                        />
                                    </label>
                                    <label>
                                        Message
                                        <textarea
                                            lang={l}
                                            required
                                            maxLength={500}
                                            rows={4}
                                            value={item[l].message}
                                            onChange={(e) => change({ [l]: { ...item[l], message: e.target.value } })}
                                        />
                                    </label>
                                    <label>
                                        Button text
                                        <input
                                            lang={l}
                                            required
                                            maxLength={50}
                                            value={item[l].cta}
                                            onChange={(e) => change({ [l]: { ...item[l], cta: e.target.value } })}
                                        />
                                    </label>
                                </div>
                            ))}
                        </div>
                        <label>
                            Destination
                            <select
                                required
                                value={item.destination}
                                onChange={(e) => change({ destination: e.target.value })}
                            >
                                {data.destinations.map((d) => (
                                    <option key={d.target} value={d.target}>
                                        {d.label} · {d.target}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Vendure image
                            <select
                                value={item.assetId ?? ''}
                                onChange={(e) => change({ assetId: e.target.value || null })}
                            >
                                <option value="">No image</option>
                                {data.images.map((i) => (
                                    <option key={i.id} value={i.id}>
                                        {i.preview.split('/').pop()}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Native promotion
                            <select
                                value={item.promotionId ?? ''}
                                onChange={(e) => change({ promotionId: e.target.value || null, publicCoupon: false })}
                            >
                                <option value="">No promotion</option>
                                {data.deals.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name || '#' + p.id} · {p.status}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {deal?.couponCode && (
                            <label className="mc-check">
                                <input
                                    type="checkbox"
                                    checked={item.publicCoupon}
                                    onChange={(e) => change({ publicCoupon: e.target.checked })}
                                />{' '}
                                Publish current coupon when available · {deal.couponCode}
                            </label>
                        )}
                    </fieldset>
                    {deal && (
                        <p>
                            Promotion · {deal.status} · {stamp(deal.startsAt)} – {stamp(deal.endsAt)} (Mogadishu) ·{' '}
                            <Link to="/promotions/$id" params={{ id: deal.id }}>
                                View promotion
                            </Link>
                        </p>
                    )}
                    {item.promotionId && !deal && (
                        <p role="alert">Promotion unavailable. Choose another or clear it.</p>
                    )}
                    <p>
                        Changing a campaign leaves its promotion unchanged. Shared coupons have channel-wide redemption
                        counts.
                    </p>
                    {editable && (
                        <div className="mc-row">
                            <button disabled={busy} className="mc-main" value={item.mode}>
                                {item.mode === 'Draft' ? 'Save draft' : 'Save changes'}
                            </button>
                            {item.mode !== 'Enabled' && (
                                <button value="Enabled" disabled={busy}>
                                    Activate / schedule
                                </button>
                            )}
                            {item.mode === 'Enabled' && (
                                <button value="Paused" disabled={busy}>
                                    Pause
                                </button>
                            )}
                            {item.id && (
                                <button type="button" onClick={() => save('Archived')} disabled={busy}>
                                    Archive
                                </button>
                            )}
                        </div>
                    )}
                    {error && <p role="alert">{error}</p>}
                </form>
                <Preview item={item} data={data} />
            </div>
            {initial.id && scope.sales && <Insights scope={scope} campaign={initial} />}
        </>
    );
}

function Workspace({ scope }: { scope: Scope }) {
    const [data, setData] = useState<Data>();
    const [id, setId] = useState<string>();
    const [filter, setFilter] = useState('');
    const [medium, setMedium] = useState('');
    const [error, setError] = useState(false);
    const [message, setMessage] = useState('');
    const [version, refresh] = useState(0);
    const { actor, channel } = scope;
    useEffect(() => {
        let live = true;
        api.query<{ campaignWorkspace: Data }>(workspace)
            .then(({ campaignWorkspace: result }) => {
                if (!live) return;
                if (result.actorId !== actor || result.channelId !== channel) throw Error();
                setData(result);
            })
            .catch(() => {
                if (live) setError(true);
            });
        return () => {
            live = false;
        };
    }, [version, actor, channel]);
    function load(key?: string) {
        setData(undefined);
        setError(false);
        setId(key);
        refresh((n) => n + 1);
    }
    const current = id === 'new' ? blank() : data?.items.find((c) => c.id === id);
    const items = data?.items.filter((c) => (!filter || c.status === filter) && (!medium || c.medium === medium));
    return (
        <div className="mudan-campaigns">
            <header>
                <div>
                    <h1>Campaigns</h1>
                    <p>Africa/Mogadishu · Local simulation · No delivery or ad spend</p>
                </div>
                <div className="mc-row">
                    <Link to="/promotions">Native promotions</Link>
                    {!current && (
                        <button
                            onClick={() => {
                                setMessage('');
                                load();
                            }}
                        >
                            Refresh
                        </button>
                    )}
                    {scope.manage && !current && data && (
                        <button
                            className="mc-main"
                            onClick={() => {
                                setMessage('');
                                setId('new');
                            }}
                        >
                            New campaign
                        </button>
                    )}
                </div>
            </header>
            {message && <p role="status">{message}</p>}
            {error ? (
                <p role="alert">Campaigns unavailable. Check channel access and refresh.</p>
            ) : !data ? (
                <p role="status">Loading campaigns…</p>
            ) : current ? (
                <Editor
                    key={id}
                    scope={scope}
                    initial={current}
                    data={data}
                    done={(key) => {
                        setMessage(key ? 'Campaign saved.' : '');
                        load(key);
                    }}
                />
            ) : (
                <section>
                    <div className="mc-row">
                        <label>
                            Status
                            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                                <option value="">All statuses</option>
                                {['Draft', 'Scheduled', 'Active', 'Paused', 'Ended', 'Archived'].map((s) => (
                                    <option key={s}>{s}</option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Medium
                            <select value={medium} onChange={(e) => setMedium(e.target.value)}>
                                <option value="">All media</option>
                                {Object.entries(media).map(([k, v]) => (
                                    <option key={k} value={k}>
                                        {v}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    {!items?.length ? (
                        <p>
                            {data.items.length
                                ? 'No campaigns match these filters.'
                                : 'No campaigns in this channel yet.'}
                        </p>
                    ) : (
                        <div className="mc-scroll">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Campaign</th>
                                        <th>Status</th>
                                        <th>Medium</th>
                                        <th>Audience</th>
                                        <th>Start – end</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((c) => (
                                        <tr key={c.id}>
                                            <th>
                                                <button onClick={() => setId(c.id)}>{c.name}</button>
                                            </th>
                                            <td>
                                                <span className="mc-status" data-state={c.status}>
                                                    {c.status}
                                                </span>
                                            </td>
                                            <td>{media[c.medium]}</td>
                                            <td>{segments[c.audience]}</td>
                                            <td>
                                                {stamp(c.startsAt)} – {stamp(c.endsAt)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}

function CampaignRoute() {
    const { activeChannel } = useChannel();
    const { user, isAuthenticated, status } = useAuth();
    const { hasPermissions } = usePermissions();
    const has = (key: string) => hasPermissions([key]);
    if (status === 'verifying' || status === 'initial') return <p role="status">Checking access…</p>;
    if (!user || !isAuthenticated || !activeChannel || !access.every(has))
        return <p>Campaigns unavailable for this channel.</p>;
    const currencies = Array.from(
        new Set([activeChannel.defaultCurrencyCode, ...activeChannel.availableCurrencyCodes]),
    );
    const scope = {
        actor: user.id,
        channel: activeChannel.id,
        currencies,
        manage: has('ManageCampaign'),
        sales: has('ReadOrder'),
        audience: has('ReadCustomer') && has('ReadCustomerCare'),
    };
    return <Workspace key={JSON.stringify(scope)} scope={scope} />;
}

defineDashboardExtension({
    routes: [
        {
            path: '/campaigns',
            component: () => <CampaignRoute />,
            navMenuItem: {
                sectionId: 'marketing',
                id: 'mudan-campaigns',
                title: 'Campaigns',
                requiresPermission: 'ReadCampaign',
                isVisible: (ctx) => access.every((p) => ctx.hasPermissions([p])),
            },
        },
    ],
});
