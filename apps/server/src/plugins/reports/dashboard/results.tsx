import type { ReactNode } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Link } from '../../homepage/dashboard/host.js';
import { comparison, Money, rate, Report, Segment, segments, Settings, stamp } from './model';

export function Table({ title, headings, children }: { title: string; headings: string[]; children: ReactNode }) {
    return <div className="br-scroll" role="region" aria-label={title} tabIndex={0}>
        <table aria-label={title}><thead><tr>{headings.map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
            <tbody>{children}</tbody></table>
    </div>;
}

function Change({ current, previous, format = String }: {
    current: number | string | null; previous: number | string | null; format?: Money;
}) {
    if (current == null || previous == null) return <>—</>;
    const { delta, growth } = comparison(current, previous);
    return <>{delta > 0 ? '+' : ''}{format(delta)} · {growth}</>;
}

export function Sales({ data, money, currency }: { data: Report['sales']; money: Money; currency: string }) {
    const [current, previous] = data.totals;
    const labels = { orders: 'Placed orders', value: 'Placed value', average: 'Average order value',
        paid: 'Settled payments', refunded: 'Settled refunds', net: 'Net collected' };
    const rows = data.trend.map(t => ({ day: t.day, placed: Number(t.value), net: Number(t.net) }));
    return <>
        <div className="mudan-kpis" aria-label="Sales summary">
            {(['orders','value','average','net'] as const).map(k => <div key={k}>
                <span>{k === 'net' ? 'Simulated net collected' : labels[k]}</span>
                <strong>{k === 'orders' ? current[k] : money(current[k])}</strong>
                <small>Previous · {k === 'orders' ? previous[k] : money(previous[k])}</small>
            </div>)}
        </div>
        <section>
            <div className="br-line"><h2>Value by placement date</h2>
                <div className="br-key"><span>Placed value</span><span>Net collected</span></div></div>
            <div role="img" aria-label={`Daily placed value and net collected in ${currency}. Values in the table below.`}>
                <ResponsiveContainer width="100%" height={265}>
                    <LineChart data={rows} margin={{ top: 14, right: 26, bottom: 22, left: 14 }}>
                        <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="var(--border)" />
                        <XAxis dataKey="day" minTickGap={32} tickMargin={7} tickFormatter={v => v.slice(5)}
                            label={{ value: 'Placement date (MM-DD)', position: 'bottom', fill: 'currentColor' }} />
                        <YAxis width={88} axisLine={false} tickLine={false} tickFormatter={money}
                            label={{ value: currency, angle: -90, position: 'insideLeft', fill: 'currentColor' }} />
                        <Tooltip formatter={v => money(Number(v))} contentStyle={{ background: 'var(--card)', borderColor: 'var(--border)' }} />
                        <Line dataKey="placed" name="Placed value" stroke="var(--primary)" dot={rows.length <= 10} strokeWidth={3} isAnimationActive={false} />
                        <Line dataKey="net" name="Net collected" stroke="var(--br-teal)" strokeDasharray="6 4" dot={rows.length <= 10} strokeWidth={2} isAnimationActive={false} />
                    </LineChart>
                </ResponsiveContainer>
            </div>
            <details><summary>Daily values</summary>
                <Table title="Daily sales" headings={['Placement date', 'Placed value', 'Net collected']}>
                    {rows.map(t => <tr key={t.day}><th scope="row">{t.day}</th><td>{money(t.placed)}</td><td>{money(t.net)}</td></tr>)}
                </Table>
            </details>
        </section>
        <section>
            <h2>Orders placed in this period · payment status now</h2>
            {!current.orders && !Number(current.paid) && !Number(current.refunded) &&
                <p>No sales or collections for orders placed in this period.</p>}
            <Table title="Sales comparison" headings={['Measure', 'Selected', 'Previous', 'Change']}>
                {(Object.keys(labels) as (keyof typeof labels)[]).map(k => {
                    const format = k === 'orders' ? String : money;
                    return <tr key={k} className={k === 'net' || k === 'value' ? 'br-emphasis' : ''}>
                        <th scope="row">{labels[k]}</th><td>{format(current[k])}</td><td>{format(previous[k])}</td>
                        <td><Change current={current[k]} previous={previous[k]} format={format} /></td></tr>;
                })}
            </Table>
            <p>Later collections and refunds can revise this period. Cancelled orders retain their payment balance.</p>
        </section>
        <details><summary>How to read sales</summary>
            <p>Each inactive, placed Regular or Aggregate order counts once. Drafts, seller children and cancelled orders are excluded.
                Placed value includes discounts, tax and delivery before refunds. Average value divides it by the order count.</p>
            <p>Net collected subtracts settled refunds from settled payments. Authorizations and failed attempts contribute zero.
                This measures simulated receipts by order date. It cannot measure profit or cash flow by settlement date.</p>
            <p>Native Insights uses different order filters. Its Top Products samples the latest 100 matching orders.</p>
        </details>
    </>;
}

export function Products({ data, money, product, select }: {
    data: Report['products']; money: Money; product?: string; select: (id?: string) => void;
}) {
    const title = product ? 'Variant breakdown' : 'Best sellers';
    return <section>
        <div className="br-line"><h2>{title}</h2>{product && <button onClick={() => select()}>All products</button>}</div>
        <p>All qualifying orders · units descending, then ID. Historical line values include tax and allocated discounts, before refunds and without delivery.</p>
        {data.items.length ? <Table title={title} headings={[product ? 'Variant' : 'Product', product ? 'SKU' : 'Breakdown', 'Units', 'Orders', 'Line value']}>
            {data.items.map(p => <tr key={p.variantId || p.productId || 'removed'}>
                <th scope="row">{p.productId ? <Link to={product ? '/product-variants/$id' : '/products/$id'}
                    params={{ id: p.variantId || p.productId }}>{p.name}</Link> : p.name}</th>
                <td>{product ? p.sku : p.productId ? <button onClick={() => select(p.productId)}>Variants</button> : '—'}</td>
                <td>{p.units}</td><td>{p.orders}</td><td>{money(p.value)}</td></tr>)}
        </Table> : <p>No matching products on this page.</p>}
        <p>Unavailable lines are grouped without a link. An order with multiple variants counts once for its product.</p>
    </section>;
}

export function Buyers({ data, money, segment, select, settings, pagination }: {
    data: Report['buyers']; money: Money; segment: Segment; select: (value: Segment) => void; settings: Settings;
    pagination: (total: number) => ReactNode;
}) {
    const [a, b] = data.totals;
    const { highValue, inactiveDays, currency } = settings;
    const counts = { PERIOD: a.buyers, FIRST: a.firstTime, RETURNING: a.returning, WITHIN: a.repeat,
        NONE: data.none, ONE: data.one, REPEAT: data.repeat, HIGH: data.high, INACTIVE: data.inactive };
    const pointChange = a.buyers && b.buyers ? (100 * (a.repeat / a.buyers - b.repeat / b.buyers)).toFixed(1) + ' pp' : '—';
    return <>
        <section>
            <h2>Period buyers</h2>
            <p>First-time and returning buyers use all earlier sales. Orders without a current customer stay in store totals.
                {' '}Excluded from buyer figures · {data.unattributed}</p>
            <Table title="Buyer comparison" headings={['Measure', 'Selected', 'Previous', 'Change']}>
                {([['buyers', 'Distinct buyers'], ['firstTime', 'First-time'], ['returning', 'Returning']] as const).map(([k, label]) =>
                    <tr key={k}><th scope="row">{label}</th><td>{a[k]}</td><td>{b[k]}</td><td><Change current={a[k]} previous={b[k]} /></td></tr>)}
                <tr><th scope="row">Within-period repeat</th>
                    {[a,b].map((v,i) => <td key={i}>{rate(v.repeat, v.buyers)} ({v.repeat}/{v.buyers})</td>)}
                    <td>{pointChange}{b.buyers && !b.repeat ? ' · No prior baseline' : ''}</td></tr>
                <tr><th scope="row">Mean lifetime net to date</th><td>{money(a.mean)}</td><td>{money(b.mean)}</td>
                    <td><Change current={a.mean} previous={b.mean} format={money} /></td></tr>
            </Table>
            <p>A buyer with two orders can still be first-time. Mean realized value uses all payments through refresh for each period’s buyers, including zero balances.</p>
        </section>
        <section>
            <h2>Explore customers · {currency}</h2>
            <p>Period filters</p>
            <div className="br-actions">{(['PERIOD','FIRST','RETURNING','WITHIN'] as const).map(chip)}</div>
            <p>Current customers · all history. High value (≥ {currency} {highValue}) and inactive (≥ {inactiveDays} calendar days since last sale) can overlap.</p>
            <div className="br-actions">{(['NONE','ONE','REPEAT','HIGH','INACTIVE'] as const).map(chip)}</div>
            {pagination(counts[segment])}
            {data.members.items.length ? <Table title="Matching customers" headings={['Customer', 'Status now', 'Lifetime orders', 'Latest sale', 'Lifetime net', 'Included for']}>
                {data.members.items.map(c => <tr key={c.id}><th scope="row"><Link to="/customers/$id" params={{ id: c.id }}>Customer #{c.id}</Link></th>
                    <td>{c.registered ? 'Registered' : 'Guest'}</td><td>{c.orders}</td><td>{c.latest ? stamp(c.latest) : '—'}</td>
                    <td>{money(c.value)}</td><td>{segments[segment]}</td></tr>)}
            </Table> : <p>No matching customers on this page.</p>}
        </section>
        <section>
            <h2>30-day repurchase</h2>
            <p>By month of first purchase. Another sale within 30 days counts once, even after the selected period. Buyers need 30 full days of observation.</p>
            {data.retention.length ? <Table title="Repurchase by acquisition month" headings={['First purchase', 'Retained', 'Eligible', 'Still waiting', 'Rate']}>
                {data.retention.map(r => <tr key={r.month}><th scope="row">{r.month}{r.partial ? ' · partial' : ''}</th>
                    <td>{r.retained}</td><td>{r.eligible}</td><td>{r.waiting}</td><td>{rate(r.retained, r.eligible)}</td></tr>)}
            </Table> : <p>No first-time buyers in this period.</p>}
        </section>
        <section><h2>Illustrative first 90 days · {data.estimate == null ? 'Insufficient history' : money(data.estimate)}</h2>
            <p>{data.sample} fully observed buyers · minimum 30. Mean current net on orders from first purchase up to, but excluding, day 90.
                Includes zero balances across this channel and currency. This classroom estimate gives no individual or lifetime forecast.</p>
        </section>
    </>;

    function chip(id: Segment) {
        return <button key={id} aria-pressed={segment === id} onClick={() => select(id)}>{segments[id]} · {counts[id]}</button>;
    }
}
