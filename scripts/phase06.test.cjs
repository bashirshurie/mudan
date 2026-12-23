// Never resolve customer, session or order data in public. The entire DDL and all rows roll back.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const load = require('node:module').createRequire(
    require('node:path').resolve(__dirname, '../apps/server/package.json'),
);
process.env.TS_NODE_PROJECT = load.resolve('./tsconfig.json');
load('ts-node/register/transpile-only');
const { Campaigns1798010000000 } = load('./src/migrations/1798010000000-campaigns.ts');
const { status, parseCampaign, selectLink, freezeLink } = load('./src/plugins/campaigns/campaign.ts');
const { audienceQuery, estimate, performance } = load('./src/plugins/campaigns/metrics.ts');
const { creative, local } = load('./src/plugins/campaigns/dashboard/model.ts');
const { sales } = load('./src/plugins/reports/commerce.ts');
const { period } = load('./src/plugins/reports/period.ts');
let db;
const query = async (sql, params) => (await db.query(sql, params)).rows;
const first = async (...args) => (await query(...args))[0];
const now = new Date('2026-12-23T10:00:00Z');
const range = period({ days: 30 }, now);
const bounds = [1, 'USD', ...range.bounds];
const input = {
    name: 'Demo',
    slug: 'hodan',
    objective: 'Introduce Hodan',
    medium: 'email',
    audience: 'ONE',
    mode: 'Enabled',
    startsAt: '2026-12-20T00:00:00+03:00',
    endsAt: '2026-12-24T00:00:00+03:00',
    destination: '/product/hodan-crepe-abaya',
    assetId: 1,
    publicCoupon: false,
    en: { title: 'Hodan', message: 'In merlot', cta: 'Explore' },
    so: { title: 'Hodan', message: 'Cabaayad', cta: 'Eeg' },
};

before(async () => {
    db = await require('./fixture-db.cjs')();
    await query(`
        SET LOCAL TIME ZONE 'Africa/Mogadishu';
        CREATE TABLE channel(id int PRIMARY KEY);
        CREATE TABLE asset(id int PRIMARY KEY);
        CREATE TABLE promotion(id int PRIMARY KEY);
        CREATE TABLE session(id int PRIMARY KEY, "apiType" text, "userId" int, "activeChannelId" int, invalidated boolean, expires timestamptz);
        CREATE TABLE "order" (id int PRIMARY KEY,"createdAt" timestamp DEFAULT now(), "customerId" int, "orderPlacedAt" timestamp,
            "subTotalWithTax" int DEFAULT 6800, "shippingWithTax" int DEFAULT 0, "couponCodes" text DEFAULT '',
            state text DEFAULT 'PaymentSettled', active boolean DEFAULT false, "currencyCode" text DEFAULT 'USD',
            type text DEFAULT 'Regular', "aggregateOrderId" int);
        CREATE TABLE order_channels_channel ("orderId" int,"channelId" int);
        CREATE TABLE order_promotions_promotion ("orderId" int,"promotionId" int);
        CREATE TABLE payment (id int,"orderId" int,state text,amount int);
        CREATE TABLE refund ("paymentId" int,state text,total int);
        CREATE TABLE customer (id int,"userId" int,"deletedAt" timestamp,"emailAddress" text,"phoneNumber" text);
        CREATE TABLE "user" (id int,verified boolean,"deletedAt" timestamp);
        CREATE TABLE customer_channels_channel ("customerId" int,"channelId" int);
        CREATE TABLE mudan_preference_event(id serial,"channelId" int,"customerId" int,medium text,"after" boolean);
        INSERT INTO channel VALUES(1),(2);
        INSERT INTO session VALUES(1,null,null,1,false,now()+interval '2 days'),(2,'shop',7,1,false,now()+interval '2 days');
        INSERT INTO "order"(id,"customerId","orderPlacedAt") VALUES (1,1,'2026-12-18'),(2,2,'2026-12-20'),(3,2,'2026-09-01');
        INSERT INTO order_channels_channel VALUES(1,1),(2,1),(3,1);
        INSERT INTO customer VALUES (1,1,null,'a@example.invalid','+252611234567'),(2,2,null,'b@example.invalid','123'),(3,3,null,'c@example.invalid',null);
        INSERT INTO "user" VALUES(1,true,null),(2,true,null),(3,false,null);
        INSERT INTO customer_channels_channel VALUES(1,1),(2,1),(3,1);
        INSERT INTO payment VALUES(1,1,'Settled',6800),(2,2,'Settled',9000),(3,3,'Settled',6000);
    `);
    await new Campaigns1798010000000().up(db);
    await query(`INSERT INTO mudan_campaign ("channelId",slug,name,objective,audience,medium,"startsAt","endsAt",mode,en,so,destination)
        SELECT channel,slug,'Demo','Test','ALL',medium,now()-interval '1 day',now()+interval '1 day','Enabled','{}','{}','/search'
        FROM (VALUES (1,'first','email'),(1,'second','social'),(2,'first','search')) t(channel,slug,medium)`);
});
after(async () => {
    try {
        await db?.query('ROLLBACK');
    } finally {
        await db?.end();
    }
});
beforeEach(() => query('SAVEPOINT sample'));
afterEach(() => query('ROLLBACK TO sample'));

test('inclusive start, exclusive end, Mogadishu midnight, pause, draft and archive', () => {
    const row = { ...input, startsAt: new Date(input.startsAt), endsAt: new Date(input.endsAt) };
    assert.equal(local(input.startsAt), '2026-12-20T00:00');
    assert.equal(status(row, new Date(+row.startsAt - 1)), 'Scheduled');
    assert.equal(status(row, row.startsAt), 'Active');
    assert.equal(status(row, row.endsAt), 'Ended');
    for (const mode of ['Draft', 'Paused', 'Archived']) assert.equal(status({ ...row, mode }, now), mode);
});

test('reject unsafe links, missing translations, invalid references and reversed dates', () => {
    assert.equal(parseCampaign(input).assetId, '1');
    for (const patch of [
        { slug: '../admin' },
        { destination: '//example.invalid' },
        { destination: '/search?url=x' },
        { so: { ...input.so, cta: ' ' } },
        { endsAt: input.startsAt },
        { assetId: '-3' },
        { promotionId: '2147483648' },
        { medium: '?x' },
    ]) {
        assert.throws(() => parseCampaign({ ...input, ...patch }));
    }
});

test('creative generates four local formats with validated, channel-independent link parameters', () => {
    const { link, copy } = creative(input, 'so', 'SAVE');
    assert.match(link, /\/so\/campaigns\/hodan\?utm_source=mudan&utm_medium=email&utm_campaign=hodan$/);
    assert.equal(Object.keys(copy).length, 4);
    for (const value of Object.values(copy)) assert.ok(value.includes(link) && value.includes('SAVE'));
    assert.equal(creative({ ...input, slug: 'a&b' }, 'en'), undefined);
});

const select = (id = 1, bag = 1) => query(selectLink, [1, id, 1, null, bag]);
const freeze = (session = 1, order = 1, user = null) => query(freezeLink, [session, 1, order, user]);
const placed = () =>
    query(
        'SELECT "orderId","campaignId",medium,"sessionId","selectedAt" FROM mudan_campaign_link WHERE "orderId" IS NOT NULL',
    );

test('last valid selection wins and placement consumes session metadata exactly once', async () => {
    await select();
    await select(2);
    await select(2);
    assert.equal((await select(3)).length, 0);
    await freeze();
    await freeze(1, 2);
    await select();
    await freeze();
    assert.deepEqual(await placed(), [
        { orderId: 1, campaignId: 2, medium: 'social', sessionId: null, selectedAt: null },
    ]);
});

test('a replaced session, changed account, different bag and stale selection never claim a sale', async () => {
    await select();
    await freeze(2, 1, 7);
    await freeze(1, 1, 7);
    await select();
    await freeze(1, 2);
    await select();
    await query(`UPDATE mudan_campaign_link SET "selectedAt"=now()-interval '24 hours'`);
    await freeze();
    assert.deepEqual(await placed(), []);
});

test('recheck pause and expiry between CTA and checkout', async () => {
    await select();
    await query("UPDATE mudan_campaign SET mode='Paused' WHERE id=1");
    await freeze();
    assert.equal((await select()).length, 0);
    await select(2);
    await query(`UPDATE mudan_campaign SET "endsAt"=now() WHERE id=2`);
    await freeze();
    assert.deepEqual(await placed(), []);
});

const group = async (segment, medium = 'email', amount = 15000, days = 90) =>
    estimate(await query(audienceQuery, [...bounds, now, amount, days, segment, medium]), medium);
test('same first, lifetime orders, inclusive net threshold and inactivity boundaries as Buyers', async () => {
    for (const segment of ['ONE', 'FIRST', 'REPEAT', 'HIGH']) assert.equal((await group(segment)).population, 1);
    assert.equal((await group('HIGH', 'email', 15001)).population, 0);
    assert.equal((await group('INACTIVE', 'email', 15000, 5)).population, 1);
    assert.equal((await group('INACTIVE', 'email', 15000, 6)).population, 0);
});

test('verified owner, current opt-in, usable destination, withdrawal, no choice and contact reset', async () => {
    assert.deepEqual(await group('ALL'), { population: 3, eligible: 0 });
    await query(`INSERT INTO mudan_preference_event("channelId","customerId",medium,"after") VALUES
        (1,1,'email',true),(1,2,'whatsapp',true),(1,3,'email',true),(2,2,'email',true)`);
    assert.equal((await group('ALL')).eligible, 1);
    assert.equal((await group('ALL', 'whatsapp')).eligible, 0);
    await query(`INSERT INTO mudan_preference_event("channelId","customerId",medium,"after") VALUES
        (1,1,'email',false),(1,1,'whatsapp',true),(1,1,'whatsapp',NULL)`);
    assert.equal((await group('ALL')).eligible, 0);
    assert.equal((await group('ALL', 'whatsapp')).eligible, 0);
    assert.equal((await group('ALL', 'social')).eligible, null);
});

test('channel and currency placement ledger agrees with reports, coupon-only activity stays separate', async () => {
    await select();
    await freeze();
    await query(`UPDATE "order" SET "couponCodes"='OTHER,CLASS' WHERE id=2;
        INSERT INTO order_promotions_promotion VALUES(2,9);
        INSERT INTO refund VALUES(1,'Settled',200),(1,'Failed',900);
        INSERT INTO "order"(id,"orderPlacedAt",active,state,"currencyCode")
        VALUES(4,'2026-12-19',true,'AddingItems','USD'),(5,'2026-12-19',false,'Draft','USD'),
            (6,'2026-12-19',false,'PaymentSettled','EUR'),(7,'2026-12-19',false,'PaymentSettled','USD');
        INSERT INTO order_channels_channel VALUES(4,1),(5,1),(6,1),(7,2);
        INSERT INTO mudan_campaign_link("channelId","campaignId",medium,"orderId")
            SELECT 1,1,'email',generate_series(4,7)`);
    const report = () => first(performance, [...bounds.slice(0, 4), 1, 9, 'class']);
    assert.deepEqual(await report(), { orders: 1, value: '6800', net: '6600', refunded: '200', redemptions: 1 });
    await query(`UPDATE "order" SET state='Cancelled' WHERE id=1`);
    const totals = (await first(sales, [...bounds, range.end])).totals[0];
    assert.deepEqual(await report(), {
        orders: 0,
        value: '0',
        net: String(+totals.net - 9000),
        refunded: totals.refunded,
        redemptions: 1,
    });
});

test('downgrade cannot discard campaign history', async () => {
    await assert.rejects(new Campaigns1798010000000().down(), /Keep campaign history/);
});
