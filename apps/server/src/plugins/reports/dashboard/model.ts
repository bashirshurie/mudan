export const sections = {
    SALES: { title: 'Sales', permissions: ['ReadOrder'], fields:
        'sales { totals { orders value average paid refunded net } trend { day value net } }' },
    PRODUCTS: { title: 'Products', permissions: ['ReadOrder', 'ReadCatalog'], fields:
        'products { items { productId variantId name sku units orders value } hasMore }' },
    BUYERS: { title: 'Buyers', permissions: ['ReadOrder', 'ReadCustomer'], fields: `buyers {
        totals { buyers firstTime returning repeat mean } unattributed
        retention { month partial retained eligible waiting } sample estimate none one repeat high inactive
        members { items { id registered orders latest value } hasMore }
    }` },
    BAGS: { title: 'Active bags', permissions: ['ReadOrder'], fields: 'bags { active idle value }' },
    FAVORITES: { title: 'Favorites', permissions: ['ReadCatalog', 'ReadFavoriteInsights'], fields:
        'favorites { items { productId name savers } hasMore }' },
    PREFERENCES: { title: 'Preferences', permissions: ['ReadCustomer', 'ReadCustomerCare'], fields:
        'preferences { medium customers optedIn optedOut noChoice }' },
};
export type Section = keyof typeof sections;
export function allowed(hasPermissions: (keys: string[]) => boolean) {
    return (Object.keys(sections) as Section[]).filter(s => sections[s].permissions.every(p => hasPermissions([p])));
}

export const segments = {
    PERIOD: 'Period buyers', FIRST: 'First-time', RETURNING: 'Returning', WITHIN: '2+ in period',
    NONE: 'No purchases', ONE: 'One-time', REPEAT: 'Repeat', HIGH: 'High value', INACTIVE: 'Inactive',
};
export type Segment = keyof typeof segments;
export type Settings = {
    days: number; start: string; end: string; currency: string; highValue: string;
    idleHours: number; inactiveDays: number;
};
export type Page<T> = { items: T[]; hasMore: boolean };
export type Money = (value: string | number | null) => string;
export type Report = {
    administratorId: string; channelId: string; refreshedAt: string; currency: string;
    range: { start: string; end: string; previousStart: string; previousEnd: string; partial: boolean };
    sales: {
        totals: { orders: number; value: string; paid: string; refunded: string; net: string; average: string | null }[];
        trend: { day: string; value: string; net: string }[];
    };
    products: Page<{ productId: string; variantId: string; sku: string; name: string; units: number; orders: number; value: string }>;
    buyers: {
        totals: { buyers: number; firstTime: number; returning: number; repeat: number; mean: string | null }[];
        unattributed: number; none: number; one: number; repeat: number; high: number; inactive: number;
        sample: number; estimate: string | null;
        retention: { month: string; partial: boolean; retained: number; eligible: number; waiting: number }[];
        members: Page<{ id: string; registered: boolean; orders: number; latest: string | null; value: string }>;
    };
    bags: { active: number; idle: number; value: string };
    favorites: Page<{ productId: string; name: string; savers: number }>;
    preferences: { medium: string; customers: number; optedIn: number; optedOut: number; noChoice: number }[];
};

export const stamp = (iso: string) => new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Mogadishu', dateStyle: 'medium', timeStyle: 'medium',
}).format(new Date(iso));
export const rate = (n: number, d: number) => d ? (100 * n / d).toFixed(1) + '%' : '—';

// Averages can contain fractions of a minor unit. Only format the results.
export function comparison(current: number | string, previous: number | string) {
    const baseline = Number(previous);
    const delta = Number(current) - baseline;
    return { delta, growth: baseline === 0 ? 'No prior baseline' : rate(delta, Math.abs(baseline)) };
}
