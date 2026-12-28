export const media: Record<string, string> = {
    email: 'Email',
    whatsapp: 'WhatsApp',
    social: 'Social media',
    search: 'Search advertising',
};
export const segments: Record<string, string> = {
    ALL: 'All customers',
    FIRST: 'First in period',
    ONE: 'One-time',
    REPEAT: 'Repeat',
    HIGH: 'High value',
    INACTIVE: 'Inactive',
};
export type Copy = { title: string; message: string; cta: string };
export type Campaign = {
    id?: string;
    revision?: number;
    slug: string;
    name: string;
    objective: string;
    medium: string;
    audience: string;
    startsAt: string;
    endsAt: string;
    mode: string;
    status?: string;
    en: Copy;
    so: Copy;
    destination: string;
    assetId: string | null;
    promotionId: string | null;
    publicCoupon: boolean;
};
export type Scope = {
    actor: string;
    channel: string;
    currencies: string[];
    manage: boolean;
    sales: boolean;
    audience: boolean;
};
export type Data = {
    actorId: string;
    channelId: string;
    items: Campaign[];
    images: { id: string; preview: string }[];
    destinations: { target: string; label: string }[];
    deals: { id: string; name: string; status: string; startsAt?: string; endsAt?: string; couponCode?: string }[];
};
export const workspace = `query Campaigns {
    campaignWorkspace {
        actorId channelId items {
            id revision name slug objective medium audience startsAt endsAt mode status
            en {title message cta} so {title message cta} destination assetId promotionId publicCoupon
        }
        images {id preview} destinations {target label} deals {id name status startsAt endsAt couponCode}
    }
}`;

export const local = (date: string) => new Date(+new Date(date) + 3 * 3600000).toISOString().slice(0, 16);
export const stamp = (date?: string) => (date ? local(date).replace('T', ' ') : 'Open');
export function blank(): Campaign {
    const now = Date.now();
    return {
        name: '',
        slug: '',
        objective: '',
        audience: 'ALL',
        medium: 'social',
        mode: 'Draft',
        startsAt: new Date(now).toISOString(),
        endsAt: new Date(now + 30 * 86400000).toISOString(),
        en: { title: '', message: '', cta: '' },
        so: { title: '', message: '', cta: '' },
        destination: '/search',
        assetId: null,
        promotionId: null,
        publicCoupon: false,
    };
}

export function creative(c: Campaign, language: 'so' | 'en', coupon?: string) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.slug) || c.slug.length > 80 || !Object.keys(media).includes(c.medium))
        return;
    const host = globalThis.location?.hostname === '127.0.0.1' ? '127.0.0.1' : 'localhost';
    const link = `http://${host}:3001/${language}/campaigns/${c.slug}?utm_source=mudan&utm_medium=${c.medium}&utm_campaign=${c.slug}`;
    const { title, message, cta } = c[language];
    const code = coupon
        ? (language === 'so' ? 'Ka hubi markaad dalbanayso' : 'Check at checkout') + ' · ' + coupon
        : '';
    const parts = [message, code, cta + ' ' + link].filter(Boolean);
    const copy = {
        email: [title, ...parts].join('\n\n'),
        whatsapp: ['*' + title + '*', ...parts].join('\n'),
        social: [title, ...parts, '#MUDAN'].join('\n'),
        search: [title.slice(0, 30), message.slice(0, 90), code, cta, link].filter(Boolean).join('\n'),
    };
    return { link, copy };
}
