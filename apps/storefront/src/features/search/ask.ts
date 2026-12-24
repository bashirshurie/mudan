'use server';
import {submitShopping, type Reply} from './shopping-data';

export async function ask(
    kind: 'chat' | 'search',
    text: string,
    external: boolean,
    previous?: Record<string, unknown>,
): Promise<Reply> {
    try {
        return await submitShopping({kind, text, external, previous});
    } catch {
        return {reason: 'error'};
    }
}
