import { useQuery } from '@tanstack/react-query';
import { api, defineDashboardExtension, useChannel, usePermissions } from '../../homepage/dashboard/host.js';

type Contact = {
    order: {
        orderContactEmail: string | null;
        customer?: { emailAddress: string; user?: { id: string } | null } | null;
    } | null;
};

function OrderEmails({ id }: { id: string }) {
    const { activeChannel } = useChannel();
    const { hasPermissions } = usePermissions();
    const readCustomer = hasPermissions(['ReadCustomer']);
    const { data, isError } = useQuery({
        queryKey: ['mudan-order-emails', activeChannel?.id, id, readCustomer],
        enabled: !!activeChannel && hasPermissions(['ReadOrder']),
        gcTime: 0,
        queryFn: () => api.query<Contact>(`query OrderEmails($id: ID!, $account: Boolean!) {
            order(id: $id) {
                orderContactEmail
                customer @include(if: $account) { emailAddress user { id } }
            }
        }`, { id, account: readCustomer }),
    });
    if (isError) return <p role="alert">Unable to load order contact.</p>;
    if (!data?.order) return null;
    const { customer, orderContactEmail } = data.order;
    return <dl className="space-y-2 text-sm">
        {readCustomer && <div>
            <dt className="font-medium">Customer account email</dt>
            <dd className="break-all">{customer?.user ? customer.emailAddress : 'No linked account'}</dd>
        </div>}
        <div>
            <dt className="font-medium">Order contact email</dt>
            <dd className="break-all">{orderContactEmail ?? 'Not recorded'}</dd>
        </div>
    </dl>;
}

defineDashboardExtension({
    pageBlocks: [{
        id: 'mudan-order-contact', title: 'Email details', requiresPermission: 'ReadOrder',
        location: { pageId: 'order-detail', column: 'side', position: { blockId: 'customer', order: 'after' } },
        shouldRender: context => !!context.entity?.id,
        component: ({ context }) => context.entity ? <OrderEmails id={context.entity.id} /> : null,
    }],
});
