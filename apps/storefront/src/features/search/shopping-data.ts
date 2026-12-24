import 'server-only';
import {getLocale} from 'next-intl/server';
import {graphql} from '@/platform/vendure/graphql';
import {query, mutate} from '@/platform/vendure/api';
import {getActiveCurrencyCode} from '@/features/currency/currency-server';

const guide = graphql(`
    query ShoppingGuide {
        shoppingGuide
    }
`);
const matches = graphql(`
    query ShoppingMatches($text: String!) {
        shoppingMatches(text: $text)
    }
`);
const ask = graphql(`
    mutation ShoppingRequest($input: JSON!) {
        askShop(input: $input)
    }
`);

export type Part = {key: string; query: string; label: string};
export type Guide = {assistant: boolean; search: boolean; external: boolean; welcome: string; prompts: string[]};
export type Reply = {
    answer?: string;
    reason: string;
    query?: string;
    parts?: Part[];
    previous?: Record<string, unknown>;
    cards?: {
        name: string;
        color: string;
        size: string;
        price: number;
        image: string | null;
        shown?: string | null;
        href: string;
        available: boolean;
    }[];
};
type Matches = {ids: string[]; parts: Part[]; sort?: string};
async function options() {
    return {
        languageCode: await getLocale(),
        currencyCode: await getActiveCurrencyCode(),
        fetch: {cache: 'no-store' as const},
    };
}
export async function guideData() {
    return (await query(guide, undefined, await options())).data.shoppingGuide as Guide;
}
export async function matchData(text: string) {
    return (await query(matches, {text}, await options())).data.shoppingMatches as Matches | null;
}
export async function submitShopping(input: Record<string, unknown>) {
    return (await mutate(ask, {input}, {...(await options()), useAuthToken: true})).data.askShop as Reply;
}
