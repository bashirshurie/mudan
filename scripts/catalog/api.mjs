import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

export const root = fileURLToPath(new URL('../../', import.meta.url));
const env = file => parseEnv(readFileSync(root + file, 'utf8'));
const server = env('apps/server/.env');
const storefront = env('apps/storefront/.env.local');
assert.ok(server.DB_NAME === 'mudan_dev' && server.DB_HOST === '127.0.0.1' && server.DB_USERNAME === 'mudan_dev_owner' &&
    server.DB_PORT === '55434' && server.DB_SCHEMA === 'public' && storefront.VENDURE_CHANNEL_TOKEN === '__default_channel__' &&
    storefront.VENDURE_SHOP_API_URL === 'http://127.0.0.1:3000/shop-api', 'Unexpected local settings');

export function session(admin = false) {
    let token;
    const url = 'http://127.0.0.1:3000/' + (admin ? 'admin-api' : 'shop-api');
    return async function request(query, variables = {}, upload) {
        const headers = {'vendure-token': storefront.VENDURE_CHANNEL_TOKEN};
        if (token) headers.authorization = 'Bearer ' + token;
        let body = JSON.stringify({query, variables});
        if (upload) {
            const form = new FormData();
            form.append('operations', body);
            form.append('map', JSON.stringify({'0': ['variables.input.0.file']}));
            form.append('0', new Blob([readFileSync(upload)], {type: 'image/webp'}), upload.split('/').pop());
            headers['apollo-require-preflight'] = 'true';
            body = form;
        } else headers['content-type'] = 'application/json';
        const response = await fetch(url, {method:'POST', headers, body, redirect:'error', signal:AbortSignal.timeout(90000)});
        token = response.headers.get('vendure-auth-token') || token;
        const {data,errors} = await response.json();
        if (!response.ok || errors?.length || !data) {
            const message = errors?.[0]?.message || 'Missing API data';
            const sensitive = /login|createAdministrator/.test(query);
            throw Error(sensitive ? 'Credential operation failed' : message.slice(0, 260));
        }
        return data;
    };
}

export async function login(username = server.SUPERADMIN_USERNAME, password = server.SUPERADMIN_PASSWORD) {
    const api = session(true);
    const result = await api(`mutation Login($username:String!, $password:String!) {
        login(username:$username,password:$password){__typename ...on CurrentUser{id}}
    }`, {username,password});
    assert.equal(result.login.__typename,'CurrentUser','Dashboard login failed');
    return api;
}

export async function list(api, name, fields, extra = '') {
    const rows = [];
    for (;;) {
        const page = (await api(`query Page($skip: Int!) {
            ${name}(options:{take:100,skip:$skip${extra}}){totalItems items{${fields}}}
        }`,{skip:rows.length}))[name];
        rows.push(...page.items);
        if (rows.length >= page.totalItems) return rows;
        assert.ok(page.items.length, 'Incomplete ' + name);
    }
}

export const setting = 'mudan.homepage';
export const readHome = async api => (await api('{getSettingsStoreValue(key:"mudan.homepage")}')).getSettingsStoreValue;
export const setHome = async (api,value) => {
    const {setSettingsStoreValue: status} = await api(`mutation SetHome($input:SettingsStoreInput!){
        setSettingsStoreValue(input:$input){result error}
    }`,{input:{key:setting,value}});
    if (!status.result) throw Error(status.error || 'Homepage write denied');
};

