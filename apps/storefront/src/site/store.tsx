import {getActiveCustomer} from '@/features/account/customer';
import {getAuthToken} from '@/platform/vendure/auth-token';
import {BagProvider} from '@/features/cart/bag';
import {readBag} from '@/features/cart/data';
import {FavoritesProvider} from '@/features/products/wishlist';
import {Navigation} from './navigation/navbar';
import {getTopCollections} from '@/features/collections/data';
import {getRouteLocale} from '@/platform/i18n/server';

export async function Store({children}: {children: React.ReactNode}) {
    const locale = await getRouteLocale();
    const [order, collections, customer] = await Promise.all([
        readBag().catch(() => undefined),
        getTopCollections(locale).catch(() => []),
        getAuthToken().then(token => token ? getActiveCustomer() : null).catch(() => null),
    ]);
    return <BagProvider key={locale} initial={order}>
        <FavoritesProvider signedIn={!!customer}>
            <Navigation collections={collections}>{children}</Navigation>
        </FavoritesProvider>
    </BagProvider>;
}
