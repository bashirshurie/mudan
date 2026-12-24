export interface PluginInitOptions {
    assetUrlPrefix: string;
    storefront: string;
}

export type Language = 'en' | 'so';
export type Kind = 'home' | 'product' | 'collection' | 'campaigns';
export type Defaults = { brand: string; template: string; en: string; so: string; imageId: string };
export type Override = { title: string; description: string; imageId: string };
export type Image = { id: string; url: string; name: string };
export type AuditRow = {
    kind: Kind;
    id: string;
    key: string;
    locale: Language;
    name: string;
    path: string;
    title: string;
    description: string;
    automatic: string;
    image: string;
    fallbackImage: string;
    override: Override;
    eligible: boolean;
    issues: string[];
};

export type Workspace = {
    channel: string;
    actor: string;
    storefront: string;
    revision: number;
    defaults: Defaults;
    images: Image[];
    pages: AuditRow[];
};
