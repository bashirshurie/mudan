'use server';

import {graphql} from '@/platform/vendure/graphql';
import {query, mutate} from '@/platform/vendure/api';

const read = graphql(`query CommunicationPreferences {
    myCommunicationPreferences { revision choices { medium choice available } }
}`);
const save = graphql(`mutation SavePreferences($revision:String!, $email:Boolean, $whatsapp:Boolean) {
    saveCommunicationPreferences(revision:$revision, email:$email, whatsapp:$whatsapp) {
        revision choices { medium choice available }
    }
}`);

export async function communicationPreferences(changes?: {revision: string; email?: boolean; whatsapp?: boolean}) {
    try {
        const options = {useAuthToken: true};
        if (!changes) return (await query(read, undefined, options)).data.myCommunicationPreferences;
        return (await mutate(save, changes, options)).data.saveCommunicationPreferences;
    } catch {
        return null;
    }
}
