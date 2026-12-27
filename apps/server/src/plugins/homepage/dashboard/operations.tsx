import { useState } from 'react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { api, defineDashboardExtension, EditorContext, Link, useAuth, useChannel, useLocalFormat } from './host.js';
import { Gallery } from './gallery';

const queues = [
    ['Authorized', ['PaymentAuthorized']],
    ['Settled', ['PaymentSettled']],
    ['In transit', ['PartiallyShipped', 'Shipped']],
    ['Delivered', ['Delivered']],
] as const;
type Entry = {id: string; code: string; state: string; currencyCode: string; totalWithTax: number};
type Records = {totalItems: number; items: Entry[]};
const stateLabel = (state: string) => state.replace(/([a-z])([A-Z])/g, '$1 $2');
const size = 5;

function OrderQueues() {
    const { activeChannel } = useChannel();
    const { user } = useAuth();
    const { formatCurrency } = useLocalFormat();
    const [selected, select] = useState<number>();
    const [skip, setSkip] = useState(0);
    const scope = [user?.id, activeChannel?.id];
    const enabled = scope.every(Boolean);
    const counts = useQuery({
        queryKey: ['mudan-order-counts', ...scope], enabled, staleTime: 0, refetchInterval: 60000,
        queryFn: () => api.query<Record<string, Records>>(`query OrderCounts {
            ${queues.map(([,states],i) => `q${i}:orders(options:{take:1,filter:{state:{in:${JSON.stringify(states)}}}}){totalItems}`).join('\n')}
        }`),
    });
    const queue = useQuery({
        queryKey: ['mudan-order-queue', ...scope, selected, skip], enabled,
        staleTime: 0, refetchInterval: 60000,
        queryFn: selected == null ? skipToken : async () => (await api.query<{orders:Records}>(`query OrderQueue($options:OrderListOptions!) {
            orders(options:$options){totalItems items{id code state currencyCode totalWithTax}}
        }`, {options:{skip, take:size, sort:{updatedAt:'DESC'}, filter:{state:{in:queues[selected][1]}}}})).orders,
    });
    return <section className="mudan-queues">
        <div className="mudan-overline">Order queues · Simulated payments</div>
        <p>Choose a status for a quick view. The full list below has its own filters.</p>
        {counts.isError ? <p role="alert">Counts unavailable. <button onClick={() => counts.refetch()}>Retry</button></p> :
            <div className="mudan-queue-tabs">{queues.map(([title], i) =>
                <button type="button" key={title} aria-pressed={selected === i}
                    onClick={() => {setSkip(0); select(selected === i ? undefined : i);}}>
                    {title}<strong>{counts.data?.['q'+i].totalItems ?? '—'}</strong>
                </button>)}</div>}
        {selected != null && <div className="mudan-queue-list">
            {queue.isError ? <p role="alert">Orders unavailable. <button onClick={() => queue.refetch()}>Retry</button></p>
                : !queue.data ? <p role="status">Loading orders…</p> : <>
                    {!queue.data.items.length && <p>No matching orders on this page.</p>}
                    {queue.data.items.map(item => <Link key={item.id} to="/orders/$id" params={{id:item.id}}>
                        <b>{item.code}</b><span>{stateLabel(item.state)}</span>
                        <strong>{formatCurrency(item.totalWithTax,item.currencyCode)}</strong>
                    </Link>)}
                    {(skip > 0 || queue.data.totalItems > size) && <nav aria-label="Queue pages">
                        <button disabled={!skip} onClick={() => setSkip(skip-size)}>Previous</button>
                        <span>Page {skip/size+1}</span>
                        <button disabled={skip+size >= queue.data.totalItems} onClick={() => setSkip(skip+size)}>Next</button>
                    </nav>}
                </>}
        </div>}
    </section>;
}

function OrderSummary({ context: {entity} }: { context: EditorContext }) {
    const { formatCurrency } = useLocalFormat();
    if (!entity?.state || entity.totalWithTax == null || !entity.currencyCode) return null;
    const cashDue = entity.payments?.some(p => p.method === 'mudan-cash' && p.state === 'Authorized');
    return <div className="mudan-note">
        <strong>{stateLabel(entity.state)} · {formatCurrency(entity.totalWithTax,entity.currencyCode)} including tax</strong>
        <p>Simulated payments only. {cashDue ? 'Record cash collection before marking the handoff delivered.'
            : 'Check payment and fulfillment history before advancing this order.'}</p>
    </div>;
}

function Groups() {
    const { activeChannel } = useChannel();
    const { user } = useAuth();
    const { data } = useQuery({
        queryKey:['mudan-group-count',user?.id,activeChannel?.id], enabled:!!activeChannel && !!user,
        staleTime: 0,
        queryFn: () => api.query<{customerGroups:{totalItems:number}}>('{ customerGroups(options:{take:1}){totalItems} }'),
    });
    const count = data?.customerGroups.totalItems;
    return <div className="mudan-note">
        <strong>{count == null ? 'Customer groups' : count ? 'Groups in this channel · ' + count : 'No customer groups yet'}</strong>
        <p>Use groups to organize customers for service. Save a group name first, then review members.
            Membership does not imply marketing consent or create a promotion.</p>
    </div>;
}

export function registerOperations() {
    defineDashboardExtension({pageBlocks: [{
        id:'mudan-product-steps',
        location:{pageId:'product-detail', column:'full', position:{blockId:'main-form',order:'before'}},
        component:({context}) => <div className="mudan-steps">
            <div><strong>01 · Product details</strong><p>Enter the name and description for each language.</p></div>
            <div><strong>02 · Category &amp; images</strong><p>Choose a Category under Facet Values and add photographs.</p></div>
            <div><strong>03 · Options &amp; variants</strong><p>{context.entity?.id ?
                'Open a variant for its SKU, price and stock.' : 'Create the product first, then set options, prices and stock.'}</p></div>
        </div>,
    }, {
        id:'mudan-product-gallery', title:'Product images',
        location:{pageId:'product-detail', column:'side', position:{blockId:'assets',order:'replace'}},
        component:({context: {entity, form}}) => form ? <Gallery key={entity?.id ?? 'new'} entity={entity} form={form} /> : null,
    }, {
        id:'mudan-variant', location:{pageId:'product-variant-detail', column:'main', position:{blockId:'main-form',order:'before'}},
        component:() => <div className="mudan-note">
            <strong>Variant details</strong>
            <p>Keep existing SKUs stable. Check the channel currency under Price and tax, then review Stock by location.
                Allocated units are reserved for orders.</p>
        </div>,
    }, {
        id:'mudan-orders', requiresPermission:'ReadOrder',
        location:{pageId:'order-list',column:'full',position:{blockId:'list-table',order:'before'}},
        component:OrderQueues,
    }, {
        id:'mudan-order-summary', requiresPermission:'ReadOrder',
        location:{pageId:'order-detail',column:'main',position:{blockId:'order-table',order:'before'}},
        component:OrderSummary,
    }, {
        id:'mudan-groups', requiresPermission:'ReadCustomer',
        location:{pageId:'customer-group-list',column:'full',position:{blockId:'list-table',order:'before'}},
        component:Groups,
    }, {
        id:'mudan-group-members', requiresPermission:'ReadCustomer',
        location:{pageId:'customer-group-detail',column:'main',position:{blockId:'main-form',order:'after'}},
        component:({context}) => <div className="mudan-note"><strong>{context.entity?.id ? 'Review membership' : 'Name the group'}</strong>
            <p>{context.entity?.id ? 'Check each account before changing its membership. Existing promotion rules may use this group.'
                : 'Use a clear service purpose. A new group starts empty.'}</p></div>,
    }]});
}
