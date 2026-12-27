import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
    api, DashboardBaseWidget, INSIGHTS_WIDGET_QUERY_KEY, useAuth, useChannel,
    useLocalFormat, useWidgetConfig, useWidgetFilters,
} from './host.js';

const labels = { OrderTotal: 'Order value', OrderCount: 'Orders', AverageOrderValue: 'Average order' };
type Metric = keyof typeof labels;
type Result = { dashboardMetricSummary: { type: Metric; entries: { label: string; value: number }[] }[] };

export function Metrics({ id }: { id: string }) {
    const { dateRange: { from, to } } = useWidgetFilters();
    const { activeChannel } = useChannel();
    const { user } = useAuth();
    const { formatCurrency, formatDate } = useLocalFormat();
    const [config, setConfig] = useWidgetConfig<{ dataType: Metric }>();
    const metric = config.dataType in labels ? config.dataType : 'OrderTotal';
    const range = { from: from.toISOString(), to: to.toISOString() };
    const { data, isError, refetch } = useQuery({
        queryKey: [INSIGHTS_WIDGET_QUERY_KEY, 'mudan-metrics', user?.id, activeChannel?.id, range],
        enabled: !!activeChannel && !!user,
        queryFn: () => api.query<Result>(`query MudanMetrics($from:DateTime!, $to:DateTime!) {
            dashboardMetricSummary(input:{types:[OrderCount,OrderTotal,AverageOrderValue],startDate:$from,endDate:$to}) {
                type entries { label value }
            }
        }`, range),
    });
    const series = (type: Metric) => data?.dashboardMetricSummary.find(m => m.type === type)?.entries;
    const sum = (type: Metric) => series(type)?.reduce((n, e) => n + e.value, 0);
    const orders = sum('OrderCount');
    const total = sum('OrderTotal');
    // Use the period totals for the headline, never the mean of daily averages.
    const values = { OrderTotal: total, OrderCount: orders, AverageOrderValue: orders && total != null ? total / orders : null };
    const currency = activeChannel?.defaultCurrencyCode;
    const format = (key: Metric, n?: number | null) => n == null ? '—' :
        key === 'OrderCount' ? String(n) : currency ? formatCurrency(n, currency) : '—';
    const rows = series(metric)?.map(e => ({ ...e, day: formatDate(e.label, { month: 'short', day: 'numeric' }) }));
    const description = currency ? currency + ' · Simulated orders' : 'Simulated orders';
    return <DashboardBaseWidget id={id} title="Sales overview" description={description}>
        <div className="mudan-metrics">
            {isError ? <p role="alert">Metrics unavailable. <button type="button" onClick={() => refetch()}>Retry</button></p>
                : !data ? <p role="status">Loading metrics…</p> : <>
                <div className="mudan-metric-tabs" role="group" aria-label="Choose chart measure">
                    {(Object.keys(labels) as Metric[]).map(key => <button key={key} type="button"
                        aria-pressed={metric === key} onClick={() => setConfig({ dataType: key })}>
                        <span>{labels[key]}</span><strong>{format(key, values[key])}</strong>
                    </button>)}
                </div>
                {!rows?.length ? <p>No data for this period.</p> :
                    <div className="mudan-trend" role="region" aria-label={labels[metric] + ' over time'}>
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={rows} margin={{ top: 16, right: 24, bottom: 8, left: 0 }}>
                                <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="var(--border)" />
                                <XAxis dataKey="day" minTickGap={35} tickMargin={9} axisLine={false} tickLine={false} />
                                <YAxis width={metric === 'OrderCount' ? 40 : 88} tickFormatter={n => format(metric,n)}
                                    allowDecimals={false} tickLine={false} axisLine={false} />
                                <Tooltip formatter={n => format(metric, Number(n))}
                                    contentStyle={{background:'var(--card)',borderRadius:10,borderColor:'var(--border)'}} />
                                <Area dataKey="value" type="linear" name={labels[metric]} stroke="var(--primary)"
                                    strokeWidth={2.5} fill="var(--primary)" fillOpacity={.09}
                                    isAnimationActive={false} dot={rows.length <= 10} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>}
                <details><summary>View values</summary>
                    {rows?.map(row => <div key={row.label}>{row.day} · {format(metric,row.value)}</div>)}
                </details>
            </>}
        </div>
    </DashboardBaseWidget>;
}
