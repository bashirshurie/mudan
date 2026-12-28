const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const path = require('node:path');
const load = createRequire(path.resolve(__dirname, '../apps/server/package.json'));
process.env.TS_NODE_PROJECT = load.resolve('./tsconfig.json');
load('ts-node/register/transpile-only');
const {DemoGuestStrategy, details} = load('./src/plugins/demo/checkout.plugin.ts');
const {OrderContact1798400000000} = load('./src/migrations/1798400000000-order-contact.ts');
const {localAsset} = load('../storefront/src/platform/vendure/asset.ts');
const {destination} = load('../storefront/src/features/products/favorite-intent.ts');

test('only local images use the fixed storefront asset route', () => {
    for (const host of ['127.0.0.1','localhost']) {
        assert.equal(localAsset('http://' + host + ':3000/assets/preview/a.jpg?w=12'), '/assets/preview/a.jpg?w=12');
    }
    for (const url of ['http://localhost.example.invalid:3000/assets/x', '/static/logo.svg']) {
        assert.equal(localAsset(url), url);
    }
});

test('only a recognized checkout return path survives sign-in', () => {
    assert.equal(destination('/checkout'), '/checkout');
    for (const url of ['//example.invalid', '/\\example.invalid', 'https://example.invalid',
        '/checkout?next=//example.invalid', '/%2fexample.invalid', ['/checkout']]) {
        assert.equal(destination(url), '/');
    }
});

test('placement validates order contact independently of any customer lookup', () => {
    const valid = email => details.safeParse({orderId:'1', method:'mudan-cash', scenario:'success',
        shipping:'mudan-pickup', street:'', firstName:'A', lastName:'Example', email, review:'[]'}).success;
    assert.ok(valid('another+order@example.invalid'));
    for (const email of ['', null, 'a@b', ' user@example.invalid', 'a@example.invalid\r\nBcc:x',
        'x'.repeat(170) + '@example.invalid']) assert.equal(valid(email), false);
});

function strategy(existing) {
    const guest = new DemoGuestStrategy();
    const repo = {
        async query(sql) { assert.match(sql, /LOCK TABLE customer/); },
        createQueryBuilder() { return this; },
        leftJoinAndSelect() { return this; },
        where(sql, input) { assert.equal(input.email, 'a@example.invalid'); return this; },
        async getOne() { return existing; },
    };
    guest.init({get: token => token.name === 'TransactionalConnection'
        ? {getRepository: () => repo}
        : {createOrUpdate: async () => ({id: 12})}});
    return guest.setCustomerForOrder({}, {customerId:12}, {emailAddress:'A@example.invalid'});
}

test('a registered address offers authentication without updating a customer', async () => {
    const result = await strategy({id:5, user:{id:2}});
    assert.equal(result.errorCode, 'EMAIL_ADDRESS_CONFLICT_ERROR');
});

test('an unrelated guest record is protected, including the native mutation path', async () => {
    assert.equal((await strategy({id:5})).errorCode, 'GUEST_CHECKOUT_ERROR');
});

test('new guest and retry on the same active order remain possible', async () => {
    assert.equal((await strategy(null)).id, 12);
    assert.equal((await strategy({id:12})).id, 12);
});

test('the additive migration keeps older orders empty and rejects destructive rollback', async () => {
    const db = await require('./fixture-db.cjs')();
    try {
        await db.query('CREATE TABLE "order" (id int primary key); INSERT INTO "order" VALUES (1)');
        const migration = new OrderContact1798400000000();
        await migration.up(db);
        const saved = (await db.query('SELECT * FROM "order"')).rows;
        assert.deepEqual(saved, [{id:1, customFieldsContactemail:null}]);
        await assert.rejects(migration.down(), /Retain/);
        await db.query('ROLLBACK');
    } finally {
        await db.end();
    }
});
