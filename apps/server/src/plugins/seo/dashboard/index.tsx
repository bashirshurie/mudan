import { useEffect, useState } from 'react';
import { api, defineDashboardExtension, useAuth, useChannel, usePermissions } from '../../homepage/dashboard/host.js';
import type { AuditRow, Defaults, Kind, Override, Workspace } from '../types';
import './seo.css';

const access = ['ReadSeo', 'ReadCatalog'];
const kinds = { home: 'Homepage', product: 'Product', collection: 'Collection', campaigns: 'Campaign' };
const languages = { en: 'English', so: 'Somali' };
type Scope = { actor: string; channel: string; edit: boolean; record?: string };
type Save = (key: string, value: Defaults | Override) => Promise<void>;
type Controls = { data: Workspace; save: Save; disabled: boolean };

function ImagePicker({ data, id, onChange }: { data: Workspace; id: string; onChange: (id: string) => void }) {
    return (
        <label>
            Social image
            <select value={id} onChange={(e) => onChange(e.target.value)}>
                <option value="">Automatic</option>
                {data.images.map((i) => (
                    <option key={i.id} value={i.id}>
                        {i.name}
                    </option>
                ))}
            </select>
        </label>
    );
}

function SiteDefaults({ data, disabled, save }: Controls) {
    const [site, set] = useState(data.defaults);
    const image = data.images.find((asset) => asset.id === site.imageId);
    return (
        <fieldset disabled={disabled} className="seo-edit">
            <div>
                <label>
                    Brand
                    <input
                        value={site.brand}
                        maxLength={45}
                        onChange={(e) => set({ ...site, brand: e.target.value })}
                    />
                </label>
                <label>
                    Title template
                    <input
                        value={site.template}
                        maxLength={80}
                        onChange={(e) => set({ ...site, template: e.target.value })}
                    />
                </label>
                <p>
                    Include {'{title}'} and {'{brand}'} once each.
                </p>
                <ImagePicker data={data} id={site.imageId} onChange={(imageId) => set({ ...site, imageId })} />
                {image ? (
                    <img className="seo-thumb" src={image.url} alt={image.name} />
                ) : (
                    <p>Uses the published homepage banner when available.</p>
                )}
            </div>
            <div>
                {(['en', 'so'] as const).map((lang) => (
                    <label key={lang}>
                        {languages[lang]} default description
                        <textarea
                            lang={lang}
                            value={site[lang]}
                            maxLength={320}
                            onChange={(e) => set({ ...site, [lang]: e.target.value })}
                        />
                    </label>
                ))}
                <button type="button" className="seo-save" onClick={() => save('site', site)}>
                    Save site defaults
                </button>
            </div>
        </fieldset>
    );
}

function Editor({ row, data, disabled, save }: Controls & { row: AuditRow }) {
    const [draft, set] = useState(row.override);
    const site = data.defaults;
    const title = site.template.replace(/\{(title|brand)\}/g, (_, key) =>
        key === 'brand' ? site.brand : draft.title.trim() || row.name,
    );
    const description = draft.description.trim() || row.automatic;
    const image = data.images.find((i) => i.id === draft.imageId)?.url || row.fallbackImage;
    return (
        <div className="seo-edit">
            <fieldset disabled={disabled}>
                <label>
                    SEO title
                    <input
                        lang={row.locale}
                        value={draft.title}
                        maxLength={120}
                        placeholder={row.name}
                        onChange={(e) => set({ ...draft, title: e.target.value })}
                    />
                </label>
                <label>
                    Meta description
                    <textarea
                        lang={row.locale}
                        value={draft.description}
                        maxLength={320}
                        placeholder={row.automatic}
                        onChange={(e) => set({ ...draft, description: e.target.value })}
                    />
                </label>
                <ImagePicker data={data} id={draft.imageId} onChange={(imageId) => set({ ...draft, imageId })} />
                <p>Leave fields blank for automatic values. SEO saves separately from page content.</p>
                <div className="seo-flex">
                    <button type="button" className="seo-save" onClick={() => save(row.key, draft)}>
                        Save SEO
                    </button>
                    <button type="button" onClick={() => set({ title: '', description: '', imageId: '' })}>
                        Clear overrides
                    </button>
                </div>
            </fieldset>
            <section aria-label="Local previews" aria-live="polite">
                <h3>Search snippet · Approximation</h3>
                <div className="seo-snippet" lang={row.locale}>
                    <small>{row.eligible ? data.storefront + row.path : '—'}</small>
                    <strong>{title}</strong>
                    {description}
                </div>
                <p>
                    {title.length} title characters · {description.length} description characters. Aim for about 60 and
                    160. Display varies.
                </p>
                <h3>Social share · Approximation</h3>
                <div className="seo-social" lang={row.locale}>
                    {image && <img src={image} alt={row.name} />}
                    <div>
                        <b>{title}</b>
                        <p>{description}</p>
                    </div>
                </div>
            </section>
        </div>
    );
}

function ContentLink({ row }: { row: AuditRow }) {
    const { hasPermissions } = usePermissions();
    if (row.kind === 'home' && !hasPermissions(['ManageHomepage'])) return null;
    if (row.kind === 'campaigns' && !['ReadCampaign', 'ReadPromotion'].every((p) => hasPermissions([p]))) return null;
    const target = {
        home: 'mudan-homepage',
        campaigns: 'campaigns',
        product: 'products/' + row.id,
        collection: 'collections/' + row.id,
    };
    return (
        <a href={'/dashboard/' + target[row.kind]} target="_blank" rel="noreferrer">
            Edit content ↗
        </a>
    );
}

function Review({ scope }: { scope: Scope }) {
    const [data, show] = useState<Workspace>();
    const [busy, wait] = useState(false);
    const [notice, notify] = useState('');
    const [refresh, reload] = useState(0);
    const [kind, filterKind] = useState('');
    const [locale, filterLanguage] = useState('');
    const [issues, filterIssues] = useState(false);
    const [selected, select] = useState('');
    const { channel, actor, record } = scope;
    useEffect(() => {
        let active = true;
        api.query<{ seoWorkspace: Workspace }>('query ChannelSeo { seoWorkspace }')
            .then(({ seoWorkspace: result }) => {
                if (result.channel !== channel || result.actor !== actor) throw Error();
                if (active) {
                    show(result);
                    wait(false);
                }
            })
            .catch(() => {
                if (active) {
                    show(undefined);
                    notify('Cannot load SEO. Check channel access and refresh.');
                    wait(false);
                }
            });
        return () => {
            active = false;
        };
    }, [channel, actor, refresh]);

    if (!data) return <p role="status">{notice || 'Loading SEO…'}</p>;
    const save: Save = async (key, value) => {
        if (busy || !scope.edit) return;
        wait(true);
        notify('Saving…');
        try {
            await api.mutate('mutation SaveSeo($input:JSON!){saveSeo(input:$input)}', {
                input: { key, value, revision: data.revision, channel },
            });
            notify('SEO saved.');
            reload((v) => v + 1);
        } catch (err) {
            notify(err instanceof Error ? err.message.split('\n')[0].slice(0, 170) : 'Check the fields and refresh.');
            wait(false);
        }
    };
    const controls = { data, save, disabled: busy || !scope.edit };
    const pages = data.pages.filter((p) => !record || p.kind + ':' + p.id === record);
    const visible = pages.filter(
        (p) => (!kind || p.kind === kind) && (!locale || p.locale === locale) && (!issues || p.issues.length),
    );
    const current = pages.find((p) => p.key === selected) || (record ? pages[0] : undefined);
    const ready = pages.filter((p) => p.eligible && !p.issues.length).length;
    return (
        <div className={'mudan-seo' + (record ? ' seo-inline' : '')}>
            {!record && (
                <>
                    <header className="seo-flex">
                        <h1>SEO management</h1>
                        <b className="seo-private">Private · Noindex</b>
                        <a href={data.storefront + '/sitemap.xml'} target="_blank" rel="noreferrer">
                            Preview local sitemap ↗
                        </a>
                    </header>
                    <section className="seo-stats">
                        <div>
                            <b>{pages.length}</b> Localized pages
                        </div>
                        <div>
                            <b>{pages.filter((p) => p.eligible).length}</b> Sitemap candidates
                        </div>
                        <div>
                            <b>{ready}</b> No findings
                        </div>
                        <div>
                            <b>{pages.length - ready}</b> Need review
                        </div>
                    </section>
                    <details>
                        <summary>Site defaults</summary>
                        <SiteDefaults key={data.revision} {...controls} />
                    </details>
                    <details>
                        <summary>Keyword planning · English and Somali</summary>
                        <p>Use phrases where they describe the item. These are editorial ideas only.</p>
                        <ul>
                            {[
                                ['Modest fashion', 'Dhar asturan'],
                                ['Crepe abayas', 'Cabaayado kareeb ah'],
                                ['Women’s jackets', 'Jaakadaha dumarka'],
                                ['Chiffon scarves', 'Garbasaar shiifoon ah'],
                            ].map(([en, so]) => (
                                <li key={en}>
                                    {en} · <span lang="so">{so}</span>
                                </li>
                            ))}
                        </ul>
                    </details>
                </>
            )}
            <div className="seo-flex">
                {!scope.edit && <strong>Read only</strong>}
                <span role="status">{notice}</span>
                {!record && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                            notify('');
                            reload((v) => v + 1);
                        }}
                    >
                        Refresh audit
                    </button>
                )}
            </div>
            {record && (
                <div className="seo-flex">
                    {pages.map((row) => (
                        <button
                            type="button"
                            key={row.key}
                            aria-pressed={row.key === current?.key}
                            onClick={() => select(row.key)}
                        >
                            {languages[row.locale]}
                        </button>
                    ))}
                </div>
            )}
            {current && (
                <section className="seo-panel seo-current" tabIndex={-1}>
                    <div className="seo-flex">
                        <h2>
                            {current.name || kinds[current.kind]} · {languages[current.locale]}
                        </h2>
                        {current.eligible && (
                            <a href={data.storefront + current.path} target="_blank" rel="noreferrer">
                                View page ↗
                            </a>
                        )}
                        {!record && (
                            <>
                                <ContentLink row={current} />
                                <button type="button" onClick={() => select('')}>
                                    Close
                                </button>
                            </>
                        )}
                    </div>
                    <p>{current.issues.join(' ')}</p>
                    <Editor key={current.key + data.revision} row={current} {...controls} />
                </section>
            )}
            {record ? (
                !pages.length && <p>Save and publish this record in the active channel to edit SEO.</p>
            ) : (
                <section className="seo-panel">
                    <h2>Page audit</h2>
                    <div className="seo-flex">
                        <label>
                            Content type
                            <select value={kind} onChange={(e) => filterKind(e.target.value)}>
                                <option value="">All types</option>
                                {Object.entries(kinds).map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Language
                            <select value={locale} onChange={(e) => filterLanguage(e.target.value)}>
                                <option value="">Both languages</option>
                                <option value="en">English</option>
                                <option value="so">Somali</option>
                            </select>
                        </label>
                        <label>
                            <input type="checkbox" checked={issues} onChange={(e) => filterIssues(e.target.checked)} />{' '}
                            Findings only
                        </label>
                        <span>{visible.length} pages</span>
                    </div>
                    {visible.map((row) => (
                        <article key={row.key}>
                            <div>
                                <small>
                                    {kinds[row.kind]} · {languages[row.locale]}
                                </small>
                                <button
                                    type="button"
                                    className="seo-title"
                                    lang={row.locale}
                                    onClick={(e) => {
                                        select(row.key);
                                        notify('');
                                        const root = e.currentTarget.closest('.mudan-seo');
                                        requestAnimationFrame(() => {
                                            const editor = root?.querySelector<HTMLElement>('.seo-current');
                                            editor?.focus({ preventScroll: true });
                                            editor?.scrollIntoView({ block: 'start' });
                                        });
                                    }}
                                >
                                    {row.title}
                                </button>
                                <small>
                                    {row.override.title ? 'Custom title' : 'Automatic title'} ·{' '}
                                    {row.override.description ? 'Custom description' : 'Automatic description'}
                                </small>
                            </div>
                            <div>
                                {!row.eligible && <b>Excluded · </b>}
                                {row.issues.join(' ') || 'No findings'}
                            </div>
                            <ContentLink row={row} />
                        </article>
                    ))}
                </section>
            )}
        </div>
    );
}

function Seo({ record }: { record?: string }) {
    const { activeChannel } = useChannel();
    const { user, isAuthenticated, status } = useAuth();
    const { hasPermissions } = usePermissions();
    if (status === 'initial' || status === 'verifying') return null;
    if (!user || !isAuthenticated || !activeChannel || !access.every((p) => hasPermissions([p])))
        return record ? null : <p>SEO unavailable in this channel.</p>;
    const scope = { channel: activeChannel.id, actor: user.id, edit: hasPermissions(['ManageSeo']), record };
    return <Review key={JSON.stringify(scope)} scope={scope} />;
}

defineDashboardExtension({
    routes: [
        {
            path: '/seo',
            component: () => <Seo />,
            navMenuItem: {
                sectionId: 'marketing',
                id: 'mudan-seo',
                title: 'SEO management',
                requiresPermission: 'ReadSeo',
                isVisible: (ctx) => access.every((p) => ctx.hasPermissions([p])),
            },
        },
    ],
    pageBlocks: (['product', 'collection'] as Kind[]).map((kind) => ({
        id: 'mudan-seo-' + kind,
        title: 'Search and sharing',
        requiresPermission: 'ReadSeo',
        location: { pageId: kind + '-detail', column: 'main', position: { blockId: kind === 'product' ? 'custom-fields' : 'main-form', order: 'after' } },
        shouldRender: (ctx) => !!ctx.entity?.id,
        component: ({ context }) => context.entity?.id ? <Seo record={kind + ':' + context.entity.id} /> : null,
    })),
});
