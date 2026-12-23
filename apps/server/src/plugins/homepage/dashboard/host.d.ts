// Small type surface for the Vendure 3.9 host. Vite provides its virtual modules.
import type {ReactNode} from 'react';
export function useChannel(): {activeChannel?: {id:string}};
export function defineDashboardExtension(extension: {
    pageBlocks?: {
        id: string; title?: string; requiresPermission?: string;
        location: {pageId: string; column: 'main' | 'side'; position: {blockId: string; order: 'before' | 'after' | 'replace'}};
        shouldRender?: (context: {entity?: {id: string}}) => boolean;
        component: (props: {context: {entity: {id: string; createdAt: string; updatedAt: string; user?: {verified: boolean}}}}) => ReactNode;
    }[];
    routes?: {path:string; component:()=>ReactNode; navMenuItem:{
        sectionId:string; id:string; title:string; requiresPermission:string;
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
export function DashboardBaseWidget(props:{id:string;title:string;children:ReactNode}):ReactNode;
export function Link(props:{to:string;params?:{id:string};children:ReactNode}):ReactNode;
export const api:{
    query<T>(query:string, variables?:Record<string,unknown>):Promise<T>;
    mutate(query:string, variables:Record<string,unknown>):Promise<unknown>;
};

