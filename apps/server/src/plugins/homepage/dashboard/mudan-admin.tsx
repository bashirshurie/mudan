import {useEffect, useState} from 'react';
import {api, DashboardBaseWidget, defineDashboardExtension, Link, useChannel, usePermissions, useWidgetConfig} from './host.js';
import {saleable, type InventorySettings, type StockVariant} from './availability';
import { Metrics } from './metrics';
import { registerOperations } from './operations';
import './mudan-admin.css';

const stockId = 'low-stock-widget';
const shortcuts = [
    {label: 'New Product', to: '/products/new', permissions: ['CreateProduct', 'CreateCatalog']},
    {label: 'Orders', to: '/orders', permissions: ['ReadOrder']},
    {label: 'Homepage', to: '/mudan-homepage', permissions: ['ManageHomepage']},
];

const inventoryQuery = `query MudanStock($skip: Int!) {
    activeChannel { id }
    globalSettings { trackInventory outOfStockThreshold }
    productVariants(options: {skip: $skip, take: 100, sort: {id: ASC}}) {
        totalItems
        items { id sku stockOnHand stockAllocated trackInventory useGlobalOutOfStockThreshold outOfStockThreshold }
    }
}`;
type Page = {
    activeChannel: {id: string};
    globalSettings: InventorySettings;
    productVariants: {totalItems: number; items: StockVariant[]};
};
type Row = {id: string; sku: string; available: number};

function Stock({channelId, threshold, setThreshold}: {
    channelId: string; threshold: number; setThreshold: (value: number) => void;
}) {
    const [rows, setRows] = useState<Row[] | 'error'>();
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let cancelled = false;
        async function load() {
            const result: Row[] = [];
            const seen = new Set<string>();
            let total: number | undefined;
            do {
                const page = await api.query<Page>(inventoryQuery, {skip: seen.size});
                if (cancelled) return;
                const {items, totalItems} = page.productVariants;
                if (page.activeChannel.id !== channelId || (total !== undefined && totalItems !== total)
                    || (!items.length && seen.size < totalItems)) throw new Error('Inventory changed');
                total = totalItems;
                for (const item of items) {
                    if (seen.has(item.id)) throw new Error('Inventory changed');
                    seen.add(item.id);
                    const available = saleable(item, page.globalSettings);
                    if (available !== null) result.push({id: item.id, sku: item.sku, available});
                }
            } while (seen.size < total);
            setRows(result.sort((a,b) => a.available - b.available || a.sku.localeCompare(b.sku)));
        }
        void load().catch(() => {if (!cancelled) setRows('error');});
        return () => {cancelled = true;};
    }, [channelId, revision]);
    const low = Array.isArray(rows) ? rows.filter(row => row.available <= threshold) : [];
    return <>
        <div className="mudan-stock-controls">
            <label>Warn at or below{' '}
                <select value={threshold} onChange={e => setThreshold(Number(e.target.value))}>
                    {[...new Set([0, 2, 5, 10, 20, 50, threshold])].sort((a,b) => a-b)
                        .map(value => <option key={value} value={value}>{value} units</option>)}
                </select>
            </label>
            <button type="button" disabled={!rows} onClick={() => {setRows(undefined); setRevision(n => n+1);}}>
                {rows === 'error' ? 'Retry' : 'Refresh'}
            </button>
        </div>
        <p role="status">{!rows ? 'Loading stock…' : rows === 'error' ? 'Stock could not be loaded.' :
            !low.length ? 'No tracked variants at or below this level.' :
                low.length + ' of ' + rows.length + ' tracked variants'}</p>
        <ul aria-label="Low stock variants" tabIndex={low.length ? 0 : undefined}>{low.map(row => <li key={row.id}>
            <Link to="/product-variants/$id" params={{id: row.id}}>
                <span>{row.sku}</span><strong data-empty={!row.available}>
                    {row.available ? row.available + ' available' : 'Sold out'}
                </strong>
            </Link>
        </li>)}</ul>
    </>;
}

// 3.9 auto-inserts every new widget ID. Reuse the native stock slot and its saved
// threshold. A user-added instance starts in Quick actions mode, without layout writes.
function DailyWork({id}: {id: string}) {
    const {activeChannel} = useChannel();
    const {hasPermissions} = usePermissions();
    const [config, setConfig] = useWidgetConfig<{view?: string; threshold?: number}>();
    const view = config.view ?? (id === stockId ? 'stock' : 'actions');
    const links = shortcuts.filter(item => hasPermissions(item.permissions));
    const stock = view === 'stock';
    return <DashboardBaseWidget id={id} title={stock ? 'Low Stock' : 'Quick actions'}>
        <div className="mudan-daily">
            <label>View{' '}
                <select value={view} onChange={e => setConfig({view: e.target.value})}>
                    <option value="stock">Low stock</option>
                    <option value="actions">Quick actions</option>
                </select>
            </label>
            {stock ? activeChannel && <Stock key={activeChannel.id} channelId={activeChannel.id}
                threshold={config.threshold ?? 10} setThreshold={threshold => setConfig({threshold})}/> :
                links.length ? <ul>{links.map(item => <li key={item.to}>
                    <Link to={item.to}>{item.label}</Link>
                </li>)}</ul> : <p>No shortcuts available for this channel.</p>}
        </div>
    </DashboardBaseWidget>;
}

function Logo() {
    return <span className="mudan-admin-mark">MUDAN</span>;
}
function Welcome() {
    // Keep the native form fallback from serializing credentials in the URL.
    return <div className="mudan-welcome" ref={node => {
        const form = node?.closest('form');
        if (form) form.method = 'post';
    }}>
        <h1>Store administration</h1>
        <p>Sign in to manage your catalog and orders.</p>
    </div>;
}

export function registerMudanAdmin() {
    // Vendure 3.9 updates this suffix on each route. Keep the native breadcrumb.
    const title = document.head.querySelector('title');
    if (title) {
        const brandTitle = () => {
            const branded = document.title.replace(/(^| • )Vendure$/, '$1MUDAN');
            if (document.title !== branded) document.title = branded;
        };
        new MutationObserver(brandTitle).observe(title, {childList: true, subtree: true, characterData: true});
        brandTitle();
    }
    registerOperations();
    defineDashboardExtension({
        login: {logo: {component: Logo}, beforeForm: {component: Welcome}},
        toolbarItems: [{
            id: 'mudan-wordmark', position: {itemId: 'alerts', order: 'before'},
            component: () => <span className="mudan-admin-mark mudan-toolbar-mark">MUDAN</span>,
        }],
        insights: {widgets: [{
            id: 'metrics-widget', name: 'Sales overview', component: Metrics,
            defaultSize: {w: 12, h: 6, x: 0, y: 0}, minSize: {w: 6, h: 4},
            requiresPermissions: ['ReadOrder'], defaultConfig: {dataType: 'OrderTotal'}, allowMultipleInstances: false,
        }, {
            id: stockId, name: 'Low stock / Quick actions', component: DailyWork,
            defaultSize: {w: 4, h: 6, x: 4, y: 13}, minSize: {w: 3, h: 4},
            requiresPermissions: ['ReadCatalog', 'ReadProduct'],
            defaultConfig: {threshold: 10}, allowMultipleInstances: true,
        }]},
    });
}
