import 'server-only';
import {getAuthToken, setAuthToken} from '@/platform/vendure/auth-token';
import {mutate, query} from '@/platform/vendure/api';
import {LoginMutation, LoginSession, PrivateLogin, PrivateRegistration, RegistrationSession} from './graphql';

// Temporary local review trace. Only fixed stage names, result types and flags are logged.
function trace(stage: string, result: string | boolean) {
    if (process.env.MUDAN_LOGIN_DIAGNOSTICS === '1' &&
        ['http://localhost:3001', 'http://127.0.0.1:3001'].includes(process.env.NEXT_PUBLIC_SITE_URL ?? '')) {
        console.info('[shop-login]', stage, result);
    }
}

export async function privateRegistration(useAuthToken = true) {
    const result = await query(PrivateRegistration, undefined, {useAuthToken, fetch: {cache: 'no-store'}});
    trace('private-policy', result.data.privateCustomerRegistration);
    return result.data.privateCustomerRegistration;
}

export async function customerSession(username: string, password: string, justRegistered = false) {
    const original = await getAuthToken();
    // A tab can outlive a login in another tab. Only a guest session may contribute a bag.
    // Leave the browser cookie untouched until the replacement customer is confirmed.
    const signedIn = !justRegistered && !!original && !!(await query(LoginSession, undefined, {token: original})).data.activeCustomer;
    const options = {useAuthToken: !signedIn, fetch: {cache: 'no-store' as const}};
    trace('prior-shopper', signedIn);
    const credentials = {username, password};
    let token: string | undefined;
    if (!justRegistered) {
        const result = await mutate(LoginMutation, credentials, options);
        const login = result.data.login;
        trace('native', login.__typename);
        if (login.__typename === 'CurrentUser' && login.identifier.toLowerCase() === username) {
            token = result.token;
            if (!token) return {error: 'unexpectedError'} as const;
        } else if (login.__typename !== 'NotVerifiedError' || !await privateRegistration(options.useAuthToken)) {
            return {error: login.__typename === 'NotVerifiedError' ? 'verifyEmailFirst' : 'invalidCredentials'} as const;
        }
    }
    if (!token) {
        const result = await mutate(PrivateLogin, {input: credentials}, options);
        const auth = result.data.authenticate;
        trace('private', auth.__typename);
        if (auth.__typename !== 'CurrentUser' || auth.identifier !== username) {
            return {error: 'invalidCredentials'} as const;
        }
        token = result.token;
    }
    trace('rotated', !!token && token !== original);
    if (!token || token === original) return {error: 'unexpectedError'} as const;
    const session = await query(RegistrationSession, undefined, {token});
    trace('customer-match', session.data.activeCustomer?.emailAddress.toLowerCase() === username);
    if (session.data.activeCustomer?.emailAddress.toLowerCase() !== username) {
        return {error: 'unexpectedError'} as const;
    }
    await setAuthToken(token);
    trace('cookie-set', true);
    return {token, signedIn};
}
