import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, defineDashboardExtension, Link, useChannel, usePermissions } from '../../homepage/dashboard/host.js';
import './care.css';

type Task = {
    id: string; customerId: string; customer: string; subject: string; dueDate: string; overdue: boolean;
    creator: string; actor: string; createdAt: string; updatedAt: string; completedAt: string | null;
};
type Detail = { emailAddress?: string; phoneNumber?: string; id: string; createdAt: string; updatedAt: string; user?: { verified: boolean } };
type Overview = {
    sales?: { count: number; latest?: { id: string; code: string; state: string };
        payments: { amount: string; currencyCode: string }[] };
    next?: Task;
    choices?: { medium: string; choice: boolean | null; changedAt?: string }[];
};
const fields = 'id customerId customer subject dueDate overdue creator actor createdAt updatedAt completedAt';
const calendar = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Mogadishu' });
const time = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Mogadishu' });
const stamp = (iso: string) => time.format(new Date(iso));
const date = (iso: string) => calendar.format(new Date(iso));
const button = 'rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50';
const primary = 'rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-sm disabled:opacity-50';

function Retry({ retry }: { retry: () => void }) {
    return <div role="alert">Unable to load customer care. <button type="button" className={button}
        onClick={() => retry()}>Retry</button></div>;
}

function useCareMutation() {
    const client = useQueryClient();
    return useMutation({
        mutationFn: async ({ query, variables }: { query: string; variables: Record<string, string> }) => {
            const result = await api.mutate(query, variables) as Record<string, boolean>;
            return Object.values(result)[0];
        },
        onSuccess: async (_, { variables }) => {
            await client.invalidateQueries({ queryKey: ['mudan-care'] });
            if (variables.note) await client.invalidateQueries({ queryKey: ['CustomerHistory', variables.customerId] });
        },
        gcTime: 0,
    });
}

function FollowUp({ task, queue = false }: { task: Task; queue?: boolean }) {
    const { hasPermissions } = usePermissions();
    const [due, setDue] = useState(task.dueDate);
    const change = useCareMutation();
    const act = (action: string) => change.mutate({
        query: `mutation Change($id:ID!,$customerId:ID!,$action:FollowUpAction!,$dueDate:String){
            changeFollowUp(id:$id,customerId:$customerId,action:$action,dueDate:$dueDate)}`,
        variables: { id: task.id, customerId: task.customerId, action, dueDate: due },
    });
    return <div className="care-task">
        <div className="min-w-0">
            {queue && <Link to="/customers/$id" params={{ id: task.customerId }}>{task.customer}</Link>}
            <p className="font-medium">{task.subject}</p>
            <p className={task.overdue ? 'text-destructive' : 'text-muted-foreground'}>
                {task.overdue ? 'Overdue' : 'Due'} · {date(task.dueDate)}
            </p>
            <details className="text-xs text-muted-foreground">
                <summary>Activity</summary>
                <p>Created by {task.creator} · {stamp(task.createdAt)}</p>
                <p>{task.completedAt ? 'Completed' : 'Updated'} by {task.actor} · {stamp(task.completedAt || task.updatedAt)}</p>
            </details>
        </div>
        {hasPermissions(['ManageCustomerCare']) && <div className="flex flex-wrap items-center gap-2">
            {!task.completedAt && <>
                <input aria-label="New due date" type="date" value={due} onChange={e => setDue(e.target.value)} />
                <button className={button} type="button" disabled={change.isPending || !due || task.dueDate === due}
                    onClick={() => act('RESCHEDULE')}>Reschedule</button>
            </>}
            <button className={primary} type="button" disabled={change.isPending}
                onClick={() => act(task.completedAt ? 'REOPEN' : 'COMPLETE')}>{task.completedAt ? 'Reopen' : 'Complete'}</button>
            {change.isError && <span role="alert">Check for an identical open task and retry.</span>}
            {change.data === false && <span role="status">Already changed. Refresh to check.</span>}
        </div>}
    </div>;
}

function ServiceActions({ customerId, manage }: { customerId: string; manage: boolean }) {
    const { hasPermissions } = usePermissions();
    const [subject, setSubject] = useState('');
    const [dueDate, setDue] = useState('');
    const [note, setNote] = useState('');
    const create = useCareMutation();
    const save = useCareMutation();
    return <div className="flex flex-wrap gap-3">
        {manage && <details className="grow">
            <summary>Schedule follow-up</summary>
            <div className="mt-2 grid gap-2">
                <label>Subject<input value={subject} maxLength={120} onChange={e => { create.reset(); setSubject(e.target.value); }} /></label>
                <label>Due date (Mogadishu)<input type="date" value={dueDate} onChange={e => { create.reset(); setDue(e.target.value); }} /></label>
                <button type="button" className={primary} disabled={!subject.trim() || !dueDate || create.isPending}
                    onClick={() => create.mutate({
                        query: `mutation Schedule($customerId:ID!,$subject:String!,$dueDate:String!){
                            createFollowUp(customerId:$customerId,subject:$subject,dueDate:$dueDate)}`,
                        variables: { customerId, subject, dueDate },
                    }, { onSuccess: () => { setSubject(''); setDue(''); } })}>Schedule</button>
                <span role="status">{create.isError ? 'Could not schedule. Check the date and retry.' :
                    create.isSuccess ? (create.data ? 'Scheduled.' : 'Already scheduled.') : ''}</span>
            </div>
        </details>}
        {hasPermissions(['UpdateCustomer']) && <details className="grow">
            <summary>Private service note</summary>
            <div className="mt-2 grid gap-2">
                <label>Staff only · {note.length}/1000
                    <textarea value={note} rows={3} maxLength={1000} onChange={e => { save.reset(); setNote(e.target.value); }} />
                </label>
                <button type="button" className={primary} disabled={!note.trim() || save.isPending}
                    onClick={() => save.mutate({
                        query: 'mutation Note($customerId:ID!,$note:String!){addServiceNote(customerId:$customerId,note:$note)}',
                        variables: { customerId, note },
                    }, { onSuccess: () => setNote('') })}>Save private note</button>
                <span role="status">{save.isError ? 'Could not save. Check history before retrying.' :
                    save.isSuccess ? 'Saved to customer history.' : ''}</span>
            </div>
        </details>}
    </div>;
}

function CustomerOverview({ entity }: { entity: Detail }) {
    const { hasPermissions } = usePermissions();
    const { activeChannel } = useChannel();
    const orders = hasPermissions(['ReadOrder']);
    const care = hasPermissions(['ReadCustomerCare']);
    const { data, isError, refetch } = useQuery({
        queryKey: ['mudan-care', activeChannel?.id, entity.id, entity.updatedAt, orders, care],
        queryFn: async () => (await api.query<{ customerOverview: Overview }>(`
            query Overview($customerId:ID!,$orders:Boolean!,$care:Boolean!) {
                customerOverview(customerId:$customerId) {
                    sales @include(if:$orders) { count latest { id code state } payments { amount currencyCode } }
                    choices @include(if:$care) { medium choice changedAt }
                    next @include(if:$care) { ${fields} }
                }
            }`, { customerId: entity.id, orders, care })).customerOverview,
        gcTime: 0, retry: false,
    });
    if (isError) return <Retry retry={refetch} />;
    if (!data) return <p role="status">Loading overview…</p>;
    const { sales, choices, next } = data;
    return <div className="mudan-care grid gap-3 text-sm">
        <div className="care-summary">
            <div><small>Customer since</small><strong>{date(entity.createdAt)}</strong>
                <p>{!entity.user ? 'Guest · no account' : entity.user.verified ? 'Verified account' : 'Registered · email unverified'}</p>
            </div>
            <div><small>Contact on file</small>
                <p>{entity.emailAddress || 'No email saved'}</p>
                <p>{entity.phoneNumber || 'No phone saved'}</p>
            </div>
            {sales && <>
                <div><small>Placed orders</small><strong>{sales.count}</strong>
                    {sales.latest ? <p><Link to="/orders/$id" params={{ id: sales.latest.id }}>{sales.latest.code}</Link>
                        {' · '}{sales.latest.state.replace(/([a-z])([A-Z])/g, '$1 $2')}</p> : <p>No placed orders</p>}</div>
                <div><small>Net payments · simulated</small>
                    {sales.payments.length ? sales.payments.map(p => <strong key={p.currencyCode}>
                        {new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currencyCode, currencyDisplay: 'code' })
                            .format(Number(p.amount) / 100)}</strong>) : <p>None collected</p>}</div>
            </>}
        </div>
        {choices && <div className="care-summary border-t pt-2">
            {choices.map(c => <div key={c.medium}><small>{c.medium === 'email' ? 'Email' : 'WhatsApp'} marketing</small>
                {c.choice == null ? 'No choice recorded' : c.choice ? 'Opted in' : 'Opted out'}
                {c.changedAt && <small>{stamp(c.changedAt)}</small>}</div>)}
        </div>}
        {care && <div className="border-t pt-2">
            <div className="flex justify-between"><b>Next follow-up</b><Link to="/follow-ups">View queue</Link></div>
            {next ? <FollowUp task={next} key={next.id + next.dueDate} /> : <p className="text-muted-foreground">No open follow-ups</p>}
        </div>}
        <ServiceActions customerId={entity.id} manage={care && hasPermissions(['ManageCustomerCare'])} />
    </div>;
}

const filters = { OPEN: 'Open', TODAY: 'Due today', OVERDUE: 'Overdue', COMPLETED: 'Completed' };
function Queue({ channel }: { channel: string }) {
    const [filter, setFilter] = useState('OPEN');
    const [skip, setSkip] = useState(0);
    const { data, isError, refetch } = useQuery({
        queryKey: ['mudan-care', channel, 'queue', filter, skip],
        queryFn: async () => (await api.query<{ followUps: { items: Task[]; hasMore: boolean } }>(`
            query Queue($filter:FollowUpFilter!,$skip:Int!){followUps(filter:$filter,skip:$skip){
                items { ${fields} } hasMore }}`, { filter, skip })).followUps,
        gcTime: 0, retry: false,
    });
    return <section className="mudan-care mx-auto grid max-w-5xl gap-4 p-6 text-sm">
        <header><h1 className="text-2xl font-semibold">Follow-ups</h1>
            <p className="text-muted-foreground">Earliest due first · Mogadishu time</p></header>
        <div className="flex flex-wrap gap-2">{Object.entries(filters).map(([key, label]) =>
            <button type="button" key={key} className={filter === key ? primary : button}
                aria-pressed={filter === key} onClick={() => { setSkip(0); setFilter(key); }}>{label}</button>)}</div>
        {isError ? <Retry retry={refetch} /> : !data ? <p role="status">Loading follow-ups…</p> :
            <div className="rounded-lg border bg-card px-4">
                {data.items.map(task => <FollowUp key={task.id + task.dueDate} task={task} queue />)}
                {!data.items.length && <p className="py-6 text-muted-foreground">No follow-ups on this page.</p>}
            </div>}
        <div className="flex items-center gap-3">
            <button type="button" className={button} disabled={!skip} onClick={() => setSkip(skip - 10)}>Previous</button>
            <span>Page {skip / 10 + 1}</span>
            <button type="button" className={button} disabled={!data?.hasMore} onClick={() => setSkip(skip + 10)}>Next</button>
        </div>
    </section>;
}

function CareRoute() {
    const { hasPermissions } = usePermissions();
    const { activeChannel } = useChannel();
    if (!activeChannel || !hasPermissions(['ReadCustomer']) || !hasPermissions(['ReadCustomerCare'])) {
        return <p className="p-6">Follow-ups unavailable for this channel.</p>;
    }
    return <Queue key={activeChannel.id} channel={activeChannel.id} />;
}

defineDashboardExtension({
    pageBlocks: [{
        id: 'mudan-care', title: 'Customer overview', requiresPermission: 'ReadCustomer',
        location: { pageId: 'customer-detail', column: 'main', position: { blockId: 'main-form', order: 'after' } },
        shouldRender: context => !!context.entity?.id,
        component: ({ context }) => {
            const { activeChannel } = useChannel();
            if (!activeChannel || !context.entity?.id) return null;
            return <CustomerOverview key={activeChannel.id + ':' + context.entity.id} entity={context.entity} />;
        },
    }, {
        id: 'mudan-restricted-orders',
        location: { pageId: 'customer-detail', column: 'main', position: { blockId: 'orders', order: 'replace' } },
        shouldRender: () => !usePermissions().hasPermissions(['ReadOrder']),
        component: () => <p className="text-muted-foreground text-sm">Order access restricted</p>,
    }],
    routes: [{ path: '/follow-ups', component: () => <CareRoute />,
        navMenuItem: { sectionId: 'customers', id: 'mudan-follow-ups', title: 'Follow-ups', requiresPermission: 'ReadCustomerCare' } }],
});
