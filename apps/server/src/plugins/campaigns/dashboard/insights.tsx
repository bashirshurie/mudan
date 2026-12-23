import { useEffect, useState } from 'react';
import { api, useLocalFormat } from '../../homepage/dashboard/host.js';
import { Campaign, media, Scope, segments } from './model';

type Result = {
    actorId: string;
    channelId: string;
    start: string;
    end: string;
    currency: string;
    orders: number;
    value: string;
    refunded: string;
    net: string;
    redemptions: number | null;
};
type Audience = Result & { medium: string; audience: string; population: number; eligible: number | null };

export function Insights({ scope, campaign }: { scope: Scope; campaign: Campaign }) {
    const { formatCurrency } = useLocalFormat();
    const [currency, setCurrency] = useState(scope.currencies[0]);
    const [days, setDays] = useState(30);
    const [amount, setAmount] = useState(currency === 'USD' ? '150' : '');
    const [inactive, setInactive] = useState('90');
    const [dates, setDates] = useState({ start: '', end: '' });
    const [refresh, setRefresh] = useState(0);
    const [result, setResult] = useState<{ key: string; sales?: Result; audience?: Audience }>();
    const { actor, channel, audience } = scope;
    const input = JSON.stringify({
        id: campaign.id,
        currency,
        ...(days ? { days } : dates),
        ...(audience && { highValue: amount, inactiveDays: Number(inactive) }),
    });
    const key = input + refresh;
    const invalid = (!days && (!dates.start || !dates.end)) || (audience && (!inactive || !amount));
    useEffect(() => {
        if (invalid) return;
        let live = true;
        const query = `query CampaignResults($input:CampaignFilters!) {
            sales:campaignSales(input:$input){actorId channelId start end currency orders value refunded net redemptions}
            ${audience ? 'audience:campaignAudience(input:$input){actorId channelId medium audience population eligible}' : ''}
        }`;
        api.query<{ sales: Result; audience?: Audience }>(query, { input: JSON.parse(input) })
            .then((data) => {
                if (!live) return;
                if (Object.values(data).some((d) => d.actorId !== actor || d.channelId !== channel)) throw Error();
                setResult({ key, ...data });
            })
            .catch(() => {
                if (live) setResult({ key });
            });
        return () => {
            live = false;
        };
    }, [key, actor, channel, audience, input, invalid]);
    const sales = result?.key === key && result.sales;
    const group = result?.audience;
    const money = (value: string) => formatCurrency(Number(value), currency);
    return (
        <section>
            <h2>Performance · saved campaign</h2>
            <div className="mc-row">
                <label>
                    Placement dates
                    <select value={days} onChange={(e) => setDays(+e.target.value)}>
                        {[1, 7, 30, 90, 0].map((n) => (
                            <option key={n} value={n}>
                                {n === 1 ? 'Today' : n ? 'Last ' + n + ' days' : 'Custom'}
                            </option>
                        ))}
                    </select>
                </label>
                {!days &&
                    (['start', 'end'] as const).map((k) => (
                        <label key={k}>
                            {k === 'start' ? 'From' : 'Through'}
                            <input
                                type="date"
                                value={dates[k]}
                                onChange={(e) => setDates({ ...dates, [k]: e.target.value })}
                            />
                        </label>
                    ))}
                <label>
                    Currency
                    <select
                        value={currency}
                        onChange={(e) => {
                            setCurrency(e.target.value);
                            setAmount(e.target.value === 'USD' ? '150' : '');
                        }}
                    >
                        {scope.currencies.map((c) => (
                            <option key={c}>{c}</option>
                        ))}
                    </select>
                </label>
                {audience && (
                    <>
                        <label>
                            High value ≥ {currency}
                            <input
                                type="number"
                                min={0}
                                step=".01"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                            />
                        </label>
                        <label>
                            Inactive days ≥
                            <input
                                type="number"
                                min={1}
                                max={36500}
                                value={inactive}
                                onChange={(e) => setInactive(e.target.value)}
                            />
                        </label>
                    </>
                )}
                <button onClick={() => setRefresh(refresh + 1)}>Refresh figures</button>
            </div>
            {invalid ? (
                <p>Complete dates and thresholds.</p>
            ) : result?.key !== key ? (
                <p role="status">Loading…</p>
            ) : !sales ? (
                <p role="alert">Check dates, thresholds and access, then refresh.</p>
            ) : (
                <>
                    <p>
                        {sales.start} – {sales.end} · {currency} · Africa/Mogadishu · Simulated
                    </p>
                    <div className="mc-scroll">
                        <table>
                            <caption>Orders attributed by campaign link</caption>
                            <thead>
                                <tr>
                                    <th>Placed orders</th>
                                    <th>Placed value</th>
                                    <th>Settled refunds</th>
                                    <th>Net collected</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td>{sales.orders}</td>
                                    <td>{money(sales.value)}</td>
                                    <td>{money(sales.refunded)}</td>
                                    <td>{money(sales.net)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    {!sales.orders && <p>No non-cancelled link sales in this period.</p>}
                    {sales.redemptions != null && (
                        <p>
                            Current coupon · {sales.redemptions} redemptions across the channel. May overlap link sales
                            and other campaigns. Count separately.
                        </p>
                    )}
                    {group && (
                        <>
                            <h2>Audience estimate · {segments[group.audience]}</h2>
                            <p>
                                {group.population} customers in segment ·{' '}
                                {group.eligible == null
                                    ? 'No direct recipient list for this medium'
                                    : group.eligible +
                                      ' eligible for ' +
                                      media[group.medium] +
                                      ' with current opt-in and verified account'}
                                .
                            </p>
                            <p>
                                Local simulation only. First-time uses placement dates. Other segments use lifetime
                                history and current preferences. No messages are sent.
                            </p>
                        </>
                    )}
                </>
            )}
        </section>
    );
}
