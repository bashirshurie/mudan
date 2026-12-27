// Small type surface for the Vendure 3.9 host. Vite provides its virtual modules.
import type {ReactNode} from 'react';
export type Photo = {id: string; preview: string; name: string; type: string};
export type EditorContext = {
    entity?: {
        id: string; createdAt: string; updatedAt: string; user?: {verified: boolean};
        emailAddress?: string; phoneNumber?: string; state?: string; code?: string;
        totalWithTax?: number; currencyCode?: string; assets?: Photo[]; featuredAsset?: Photo;
        payments?: {method: string; state: string}[];
    };
    form?: import('react-hook-form').UseFormReturn;
};
export function AssetPickerDialog(props: {
    open:boolean; onSelect:(items:Photo[])=>void; onClose:()=>void; multiSelect:boolean; title:string;
}):ReactNode;
export const INSIGHTS_WIDGET_QUERY_KEY: string;
export function useWidgetFilters(): {dateRange:{from:Date;to:Date}};
export function useChannel(): {
    activeChannel?: {id:string; code:string; defaultCurrencyCode:string; availableCurrencyCodes:string[]};
    refreshChannels:()=>void;
};
export function useAuth(): {user?: {id:string}; isAuthenticated:boolean; status:string};
export function useLocalFormat(): {formatCurrency:(minor:number, currency:string)=>string; formatDate:(value:string, options:Intl.DateTimeFormatOptions)=>string};
export function defineDashboardExtension(extension: {
    pageBlocks?: {
        id: string; title?: string; requiresPermission?: string;
        location: {pageId: string; column: 'main' | 'side' | 'full'; position: {blockId: string; order: 'before' | 'after' | 'replace'}};
        shouldRender?: (context: {entity?: {id: string}}) => boolean;
        component: (props: {context: EditorContext}) => ReactNode;
    }[];
    routes?: {path:string; component:()=>ReactNode; navMenuItem:{
        sectionId:string; id:string; title:string; requiresPermission:string|string[];
        isVisible?:(context:{hasPermissions:(keys:string[])=>boolean})=>boolean;
    }}[];
    login?: {logo:{component:()=>ReactNode};beforeForm:{component:()=>ReactNode}};
    toolbarItems?: {id:string;component:()=>ReactNode;position:{itemId:string;order:'before'|'after'}}[];
    insights?: {widgets:{
        id:string; name:string; component:(props:{id:string})=>ReactNode;
        defaultSize:{w:number;h:number;x:number;y:number};minSize:{w:number;h:number};
        requiresPermissions:string[];defaultConfig:Record<string,unknown>;allowMultipleInstances:boolean;
    }[]};
}):void;
export function usePermissions():{hasPermissions:(permissions:string[])=>boolean};
export function useWidgetConfig<T extends Record<string,unknown>>():[T,(patch:Partial<T>)=>void];
export function DashboardBaseWidget(props:{id:string;title:string;description?:string;children:ReactNode}):ReactNode;
export function Link(props:{to:string;params?:{id:string};children:ReactNode}):ReactNode;
export const api:{
    query<T>(query:string, variables?:Record<string,unknown>):Promise<T>;
    mutate(query:string, variables:Record<string,unknown>):Promise<unknown>;
};

