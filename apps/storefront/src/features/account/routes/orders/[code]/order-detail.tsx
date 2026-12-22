import {Receipt} from '@/features/orders/receipt';
import {getActiveCustomer} from '@/features/account/customer';
import {redirect} from '@/platform/i18n/navigation';
import {getLocale} from 'next-intl/server';

export async function OrderDetail({params}: {params: Promise<{code:string}>}) {
    if (!await getActiveCustomer()) return redirect({href:'/sign-in',locale:await getLocale()});
    return <Receipt code={(await params).code}/>;
}
