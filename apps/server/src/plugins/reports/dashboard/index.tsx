import { useEffect, useRef, useState } from 'react';
import { api, defineDashboardExtension, Link, useAuth, useChannel, useLocalFormat, usePermissions } from '../../homepage/dashboard/host.js';
import { allowed, Money, rate, Report, Section, sections, Segment, Settings, stamp } from './model';
import { Buyers, Products, Sales, Table } from './results';
import './reports.css';

const defaults = (currency: string): Settings => ({
    currency, days: 30, start: '', end: '', highValue: currency === 'USD' ? '150' : '', inactiveDays: 90, idleHours: 24,
});
const dated = (section: Section) => ['SALES','PRODUCTS','BUYERS'].includes(section);
const monetary = (section: Section) => !['FAVORITES','PREFERENCES'].includes(section);
const pageSize = 10;

function Filters({ section, settings, currencies, apply }: {
    section: Section; settings: Settings; currencies: string[]; apply: (s: Settings) => void;
}) {
    const [form, setForm] = useState(settings);
    const update = (patch: Partial<Settings>) => setForm({ ...form, ...patch });
    const [invalid, setInvalid] = useState(false);
    if (!monetary(section)) return null;
    return <form className="br-actions" onSubmit={e => {
        e.preventDefault();
        if (dated(section) && !form.days && (form.end < form.start ||
            +new Date(form.end) - +new Date(form.start) >= 366 * 86400000)) { setInvalid(true); return; }
        setInvalid(false);
        apply(form);
    }}>
        {dated(section) && <>
            <label>Placement dates<select value={form.days} onChange={e => update({ days: +e.target.value })}>
                {[1,7,30,90,0].map(n => <option key={n} value={n}>{n === 1 ? 'Today' : n ? `Last ${n} days` : 'Custom'}</option>)}
            </select></label>
            {!form.days && (['start','end'] as const).map(k => <label key={k}>{k === 'start' ? 'From' : 'Through'}
                <input required type="date" value={form[k]} min="1970-01-01"
                    max={new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Mogadishu' }).format(new Date())}
                    onChange={e => update({ [k]: e.target.value })} /></label>)}
        </>}
        <label>Currency<select value={form.currency} onChange={e => update({
            currency: e.target.value, highValue: defaults(e.target.value).highValue,
        })}>{currencies.map(c => <option key={c}>{c}</option>)}</select></label>
        {section === 'BUYERS' && <>
            <label>High value ≥ {form.currency}<input required type="number" min={0} max="9999999999.99" step="0.01"
                value={form.highValue} onChange={e => update({ highValue: e.target.value })} /></label>
            <label>Inactive days ≥<input required type="number" min={1} max={36500}
                value={form.inactiveDays || ''} onChange={e => update({ inactiveDays: +e.target.value })} /></label>
        </>}
        {section === 'BAGS' && <label>Idle hours ≥<input required type="number" min={1} max={8760}
            value={form.idleHours || ''} onChange={e => update({ idleHours: +e.target.value })} /></label>}
        <button className="br-primary">Apply</button>
        <button type="button" onClick={() => {
            const reset = defaults(currencies[0]); setInvalid(false); setForm(reset); apply(reset);
        }}>Reset</button>
        {invalid && <span role="alert">Choose 1–366 days in date order.</span>}
    </form>;
}

function Snapshot({ data, settings, money }: { data: Report; settings: Settings; money: Money }) {
    const { bags, favorites, preferences } = data;
    if (bags) return <section>
        <h2>Active bags · {bags.active}</h2>
        <p>Unplaced, non-draft bags with at least one item.</p>
        <Table title="Idle bags" headings={['Idle threshold', 'Idle bags', 'Share of active bags', 'Idle value']}>
            <tr><th scope="row">{settings.idleHours} hours</th><td>{bags.idle}</td>
                <td>{rate(bags.idle, bags.active)}</td><td>{money(bags.value)}</td></tr>
        </Table>
        <p>Last order update is a proxy for activity. Inactivity suggests possible abandonment. System updates may also change this time.</p>
    </section>;
    if (favorites) return <section><h2>Popular Favorites</h2>
        <p>Distinct current savers per product. The classroom privacy rule hides counts below three.</p>
        {favorites.items.length ? <Table title="Popular Favorites" headings={['Product','Current savers']}>
            {favorites.items.map(p => <tr key={p.productId}><th scope="row"><Link to="/products/$id" params={{ id: p.productId }}>{p.name}</Link></th>
                <td>{p.savers}</td></tr>)}
        </Table> : <p>No products to display on this page.</p>}</section>;
    return <section><h2>Communication preferences</h2>
        <p>Each current customer counts once per medium. A changed contact resets the choice. These counts provide no permission to send messages.</p>
        <Table title="Effective choices" headings={['Medium','Opted in','Opted out','No choice','All customers']}>
            {preferences.map(p => <tr key={p.medium}><th scope="row">{p.medium === 'email' ? 'Email' : 'WhatsApp'}</th>
                <td>{p.optedIn}</td><td>{p.optedOut}</td><td>{p.noChoice}</td><td>{p.customers}</td></tr>)}
        </Table>
    </section>;
}

type Scope = { actor: string; channel: string; code: string; tabs: Section[]; currencies: string[] };

function Workspace({ actor, channel, code, tabs, currencies }: Scope) {
    const [section, setSection] = useState(tabs[0]);
    const [settings, setSettings] = useState(defaults(currencies[0]));
    const [segment, setSegment] = useState<Segment>('PERIOD');
    const [product, setProduct] = useState<string>();
    const [skip, setSkip] = useState(0);
    const focusPage = useRef(false);
    const [refresh, setRefresh] = useState(0);
    const [visible, setVisible] = useState(!document.hidden);
    const [response, setResponse] = useState<{ key: string; data?: Report }>();
    const { formatCurrency } = useLocalFormat();
    const { refreshChannels } = useChannel();
    // Vendure changes the function identity when the auth provider renders.
    const resync = useRef(refreshChannels);
    useEffect(() => { resync.current = refreshChannels; }, [refreshChannels]);
    const { currency, days, start, end, highValue, inactiveDays, idleHours } = settings;
    const money: Money = value => value == null ? '—' : formatCurrency(Number(value), currency);
    const reload = () => setRefresh(n => n + 1);
    const scope = monetary(section) ? currency : 'All currencies';
    const needsAmount = section === 'BUYERS' && !highValue;
    const variables = JSON.stringify({
        section, skip, ...(monetary(section) && { currency }),
        ...(dated(section) && (days ? { days } : { start, end })),
        ...(section === 'BUYERS' && { highValue, inactiveDays, segment }),
        ...(section === 'BAGS' && { idleHours }), ...(section === 'PRODUCTS' && { productId: product }),
    });
    const key = JSON.stringify([actor, channel, tabs, variables, refresh]);
    // Keep responses in this mounted account only. Discard late results,
    // including on cross-tab account changes and browser history restoration.
    useEffect(() => {
        const hide = () => { setVisible(false); setResponse(undefined); };
        const show = () => { setVisible(!document.hidden); reload(); };
        const sync = () => document.hidden ? hide() : show();
        const timer = window.setInterval(() => { if (!document.hidden) reload(); }, 60000);
        window.addEventListener('pagehide', hide);
        window.addEventListener('pageshow', show);
        window.addEventListener('storage', sync);
        document.addEventListener('visibilitychange', sync);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('pagehide', hide);
            window.removeEventListener('pageshow', show);
            window.removeEventListener('storage', sync);
            document.removeEventListener('visibilitychange', sync);
        };
    }, []);
    useEffect(() => {
        if (!visible || needsAmount) return;
        let active = true;
        api.query<{ businessReport: Report }>(`query BusinessReport($input:BusinessReportInput!) {
            businessReport(input:$input) { administratorId channelId refreshedAt currency
                range { start end previousStart previousEnd partial } ${sections[section].fields} }
        }`, { input: JSON.parse(variables) }).then(({ businessReport: data }) => {
            if (!active) return;
            if (data.administratorId !== actor || data.channelId !== channel ||
                (monetary(section) && data.currency !== currency)) {
                // A restored channel token can precede the native selector.
                // Discard the result and let Vendure reload its channel and user.
                setResponse({ key });
                resync.current();
                return;
            }
            setResponse({ key, data });
        }).catch(() => {
            if (!active) return;
            setResponse({ key });
            resync.current();
        });
        return () => { active = false; };
    }, [actor, channel, section, currency, key, variables, visible, needsAmount]);

    const result = visible && response?.key === key ? response : undefined;
    const data = result?.data;
    const range = data?.range;
    const page = data?.products || data?.buyers?.members || data?.favorites;
    const resetList = () => { focusPage.current = false; setSkip(0); setProduct(undefined); setSegment('PERIOD'); };
    const changePage = (next: number) => { focusPage.current = true; setSkip(next); };
    function pagination(total?: number) {
        if (!page || (!skip && !page.hasMore)) return null;
        const customers = total !== undefined;
        return <nav className="br-actions br-pages" aria-label={customers ? 'Customer pagination' : 'Report pagination'}
            tabIndex={-1} ref={element => {
                // The loading state replaces the table and the button that had focus.
                if (element && focusPage.current) {
                    focusPage.current = false;
                    element.focus({ preventScroll: true });
                    element.scrollIntoView({ block: 'start' });
                }
            }}>
            <button disabled={!skip} onClick={() => changePage(skip - pageSize)}>Previous</button>
            <span role="status">
                {customers && page.items.length > 0 && <>Customers {skip + 1}–{skip + page.items.length} of {total} · </>}
                Page {skip / pageSize + 1}{customers && total > skip && <> of {Math.ceil(total / pageSize)}</>}
            </span>
            <button disabled={!page.hasMore} onClick={() => changePage(skip + pageSize)}>Next</button>
        </nav>;
    }
    return <div className="mudan-reports">
        <header className="br-line"><div><h1>Business reports</h1>
            <p>{code === '__default_channel__' ? 'Default channel' : code} · {scope} · Africa/Mogadishu{monetary(section) && ' · Simulated'}</p></div>
            <button onClick={reload}>Refresh</button></header>
        <nav className="br-actions" aria-label="Report sections">{tabs.map(t =>
            <button key={t} aria-pressed={section === t} onClick={() => { resetList(); setSection(t); }}>{sections[t].title}</button>)}</nav>
        <Filters key={section} section={section} currencies={currencies} settings={settings}
            apply={value => { resetList(); setSettings(value); reload(); }} />
        {needsAmount ? <p role="status">Enter a high-value threshold in {currency} and apply it.</p> :
            !result ? <p role="status">Loading report…</p> : !data ?
                <div role="alert">Report unavailable. Check access and filters. <button onClick={reload}>Retry</button></div> :
            <>
                <div className="br-line br-meta">
                    {range ? <span>{range.start} – {range.end} · vs {range.previousStart} – {range.previousEnd}
                        {range.partial && ' · same elapsed time today'}</span> : <span>Current channel snapshot · independent of placement dates</span>}
                    <span>Refreshed {stamp(data.refreshedAt)}</span>
                </div>
                {data.sales ? <Sales data={data.sales} money={money} currency={currency} /> :
                    data.products ? <Products data={data.products} money={money} product={product}
                        select={id => { setSkip(0); setProduct(id); }} /> :
                    data.buyers ? <Buyers data={data.buyers} money={money} segment={segment} settings={settings} pagination={pagination}
                        select={s => { setSkip(0); setSegment(s); }} /> :
                    <Snapshot data={data} money={money} settings={settings} />}
                {!data.buyers && pagination()}
                <p>— means no defined value. Comparisons use unrounded amounts. Displayed amounts round to the nearest minor unit and rates to one decimal place.</p>
            </>}
    </div>;
}

function ReportsRoute() {
    const { activeChannel } = useChannel();
    const { user, isAuthenticated, status } = useAuth();
    const tabs = allowed(usePermissions().hasPermissions);
    if (status === 'verifying' || status === 'initial') return <p className="p-6" role="status">Checking access…</p>;
    if (!user || !isAuthenticated || !activeChannel || !tabs.length) return <p className="p-6">Reports unavailable for this channel.</p>;
    const currencies = Array.from(new Set([activeChannel.defaultCurrencyCode, ...activeChannel.availableCurrencyCodes]));
    const scope = { actor: user.id, channel: activeChannel.id, code: activeChannel.code, tabs, currencies };
    return <Workspace key={JSON.stringify(scope)} {...scope} />;
}

defineDashboardExtension({
    routes: [{ path: '/business-reports', component: () => <ReportsRoute />,
        navMenuItem: { sectionId: 'sales', id: 'mudan-business-reports', title: 'Business reports',
            requiresPermission: ['ReadOrder','ReadCustomerCare','ReadFavoriteInsights'],
            isVisible: ctx => allowed(ctx.hasPermissions).length > 0 } }],
});
