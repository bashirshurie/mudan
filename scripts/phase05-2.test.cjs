// Transaction-only tests. No app startup, seeding, or writes to the public schema.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('node:module').createRequire(path.resolve(__dirname, '../apps/server/package.json'));
process.env.TS_NODE_PROJECT = load.resolve('./tsconfig.json');
load('ts-node/register/transpile-only');
const { Client } = load('pg');
const { period, bounded, threshold } = load('./src/plugins/reports/period.ts');
const { sales, products, bags } = load('./src/plugins/reports/commerce.ts');
const { buyers, favorites, preferences } = load('./src/plugins/reports/buyers.ts');
const { comparison, rate } = load('./src/plugins/reports/dashboard/model.ts');
const { salesSummary } = load('./src/plugins/crm/sales.ts');
const db = new Client({ host: '127.0.0.1', port: 55451, database: 'mudan_test_052',
    user: 'lab_owner', password: process.env.MUDAN_TEST_DB_PASSWORD });
const query = async (sql, params) => (await db.query(sql, params)).rows;
const row = async (...args) => (await query(...args))[0];
const now = new Date('2026-12-23T09:00:00Z');
const dates = period({ start: '2026-12-01', end: '2026-12-22' }, now);
const params = [1, 'USD', ...dates.bounds];
const salesFor = (range = dates, currency = 'USD') => row(sales, [1, currency, ...range.bounds, range.end]);
const people = (segment = 'PERIOD', range = dates, skip = 0) =>
    row(buyers, [1, 'USD', ...range.bounds, now, '15000', 90, segment, skip]);
const ranked = (id = null, skip = 0) => query(products, [...params.slice(0,4), id, skip]);

before(async () => {
    await db.connect();
    assert.deepEqual(await row(`SELECT current_database() db, current_user AS role, inet_server_port() port,
        host(inet_server_addr()) host, system_identifier::text pin, current_setting('server_version_num') version
        FROM pg_catalog.pg_control_system()`), { db: 'mudan_test_052', role: 'lab_owner', port: 55451,
        host: '127.0.0.1', pin: process.env.MUDAN_TEST_CLUSTER_ID, version: '180007' });
    await query(`BEGIN;
        CREATE SCHEMA reports_fixture;
        SET LOCAL search_path = reports_fixture, pg_catalog;
        SET LOCAL TIME ZONE 'Africa/Nairobi';
        CREATE TABLE "order" (id int PRIMARY KEY, "customerId" int, "orderPlacedAt" timestamp,
            "subTotalWithTax" int DEFAULT 100, "shippingWithTax" int DEFAULT 0, code text,
            state text DEFAULT 'PaymentSettled', active boolean DEFAULT false, "currencyCode" text DEFAULT 'USD',
            type text DEFAULT 'Regular', "aggregateOrderId" int, "updatedAt" timestamp);
        CREATE TABLE order_channels_channel ("orderId" int PRIMARY KEY, "channelId" int);
        CREATE TABLE payment (id int, "orderId" int, state text, amount int);
        CREATE TABLE refund ("paymentId" int, state text, total int);
        CREATE TABLE customer (id int, "userId" int, "deletedAt" timestamp);
        CREATE TABLE "user" (id int, "deletedAt" timestamp);
        CREATE TABLE customer_channels_channel ("customerId" int, "channelId" int);
        CREATE TABLE order_line ("orderId" int, "productVariantId" int, quantity int, "listPrice" int DEFAULT 100,
            "listPriceIncludesTax" boolean DEFAULT true, "orderPlacedQuantity" int DEFAULT 0, "quotedLinePrice" int,
            "quotedQuantity" int, adjustments text DEFAULT '[]', "taxLines" text DEFAULT '[]');
        CREATE TABLE product (id int, "deletedAt" timestamp);
        CREATE TABLE product_variant (id int, "productId" int, sku text, "deletedAt" timestamp);
        CREATE TABLE product_channels_channel ("productId" int, "channelId" int);
        CREATE TABLE product_variant_channels_channel ("productVariantId" int, "channelId" int);
        CREATE TABLE product_translation ("baseId" int, "languageCode" text, name text);
        CREATE TABLE product_variant_translation ("baseId" int, "languageCode" text, name text);
        CREATE TABLE mudan_favorite ("channelId" int, "customerId" int, "productId" int);
        CREATE TABLE mudan_preference_event (id int, "channelId" int, "customerId" int, medium text, "after" boolean);
        INSERT INTO product SELECT generate_series(1,15);
        INSERT INTO product_channels_channel SELECT id,1 FROM product;
        INSERT INTO product_variant SELECT id,id,'sku-'||id FROM product;
        INSERT INTO product_variant_channels_channel SELECT id,1 FROM product_variant;
        INSERT INTO product_translation SELECT id,'en','Item '||id FROM product;
        INSERT INTO customer VALUES (1,1,NULL),(2,NULL,NULL),(3,NULL,NULL),(4,NULL,now()),(5,NULL,NULL);
        INSERT INTO "user" VALUES (1);
        INSERT INTO customer_channels_channel VALUES (1,1),(2,1),(3,1),(4,1),(5,2);
        INSERT INTO order_channels_channel SELECT i,1 FROM generate_series(1,200) i;
    `);
});
after(async () => { try { await query('ROLLBACK'); } finally { await db.end(); } });
beforeEach(() => query('SAVEPOINT sample'));
afterEach(() => query('ROLLBACK TO sample'));

test('inclusive Mogadishu month, partial elapsed comparison, leap dates and rejected input', () => {
    assert.equal(dates.bounds[0], '2026-11-30T21:00:00.000Z');
    assert.equal(dates.bounds[1], '2026-12-22T21:00:00.000Z');
    assert.equal(period({}, now).start, '2026-11-24');
    for (const days of [1,7,30,90]) {
        const p = period({ days }, now);
        assert.equal(p.bounds[1], now.toISOString());
        assert.equal(Date.parse(p.bounds[1]) - Date.parse(p.bounds[3]), days * 86400000);
    }
    assert.equal(period({ start: '2024-01-01', end: '2024-12-31' }, now).previousEnd, '2023-12-31');
    for (const input of [{ days: 5 }, { start: '2026-12-22' }, { start: '2026-02-29', end: dates.end },
        { start: dates.end, end: dates.start }, { start: '2024-01-01', end: '2025-01-01' },
        { start: dates.start, end: '2026-12-24' }]) assert.throws(() => period(input, now));
    assert.equal(threshold(undefined, 'USD'), '15000');
    assert.equal(threshold('12.3', 'EUR'), '1230');
    for (const invalid of [undefined, '-1', '1.234', '1e5', ' ']) assert.throws(() => threshold(invalid, 'EUR'));
    for (const invalid of [-1, 0, 1.5, 8761]) assert.throws(() => bounded(invalid, 1, 8760));
});

test('zero activity and equal partial days on either side of local midnight', async () => {
    const today = period({ days: 1 }, now);
    const empty = await salesFor(today);
    assert.equal(empty.totals[0].average, null);
    assert.deepEqual(empty.trend, [{ day: today.end, value: '0', net: '0' }]);
    await query(`INSERT INTO "order"(id,"orderPlacedAt") VALUES (1,'2026-12-22 23:59:59'),
        (2,'2026-12-23'), (3,'2026-12-22 11:59'), (4,'2026-12-22 12:00'), (5,'2026-12-23 13:00')`);
    assert.deepEqual((await salesFor(today)).totals.map(t => t.orders), [1,1]);
    assert.equal((await salesFor()).totals[0].orders, 3);
});

test('AOV compares $126 / 3 with $314 / 115 before rounding to cents for display', async () => {
    await query(`INSERT INTO "order"(id,"orderPlacedAt","subTotalWithTax")
        SELECT i,'2026-12-03',4200 FROM generate_series(1,3) i;
        INSERT INTO "order"(id,"orderPlacedAt","subTotalWithTax")
        SELECT i,'2026-11-12',CASE WHEN i=4 THEN 20000 ELSE 100 END FROM generate_series(4,118) i`);
    const [a,b] = (await salesFor()).totals;
    assert.deepEqual([a.orders,a.value,b.orders,b.value], [3,'12600',115,'31400']);
    assert.equal(Number(b.average), 31400 / 115);
    const { delta, growth } = comparison(a.average, b.average);
    assert.equal(delta, 4200 - 31400 / 115);
    assert.equal(growth, '1438.2%');
});

test('period buyer means retain fractional minor units on both sides of a comparison', async () => {
    await query(`INSERT INTO customer VALUES (6,NULL,NULL);
        INSERT INTO customer_channels_channel VALUES (6,1);
        INSERT INTO "order"(id,"customerId","orderPlacedAt")
            VALUES (1,1,'2026-12-03'),(2,2,'2026-12-03'),(3,3,'2026-11-12'),(6,6,'2026-11-12');
        INSERT INTO payment VALUES (1,1,'Settled',545),(2,3,'Settled',109)`);
    const [a,b] = (await people()).totals;
    assert.deepEqual([a.mean,b.mean], ['272.5','54.5']);
    assert.deepEqual(comparison(a.mean,b.mean), { delta: 218, growth: '400.0%' });
    assert.equal(comparison('0.5','0').growth, 'No prior baseline');
    assert.equal(comparison('-0.5','-1.5').growth, '66.7%');
    assert.equal(rate(2,3), '66.7%');
    assert.equal(rate(0,0), '—');
});

test('high-value pages include 29 tied balances once each in customer ID order', async () => {
    await query(`INSERT INTO customer SELECT generate_series(10,38);
        INSERT INTO customer_channels_channel SELECT id,1 FROM customer WHERE id>=10;
        INSERT INTO "order"(id,"customerId","orderPlacedAt") SELECT id,id,'2026-12-03' FROM customer WHERE id>=10;
        INSERT INTO payment SELECT id,id,'Settled',15000 FROM customer WHERE id>=10`);
    const ids = [];
    for (const skip of [0,10,20]) {
        const { high, members } = await people('HIGH', dates, skip);
        assert.equal(high, '29');
        // One lookahead row tells the API whether the Next button should be enabled.
        assert.equal(members.length, skip < 20 ? 11 : 9);
        ids.push(...members.slice(0,10).map(x => x.id));
    }
    assert.deepEqual(ids, Array.from({ length: 29 }, (_, i) => i + 10));
});

test('placed, cash and refund revision match CRM on two orders with multiple lines and retries', async () => {
    await query(`INSERT INTO "order"(id,"customerId","orderPlacedAt","subTotalWithTax","shippingWithTax",state)
        VALUES (1,1,'2026-12-01',6800,400,'PaymentSettled'),(2,1,'2026-12-01',6800,0,'PaymentAuthorized');
        INSERT INTO order_line VALUES (1,1,1),(1,2,1),(2,2,1);
        INSERT INTO payment VALUES (1,1,'Settled',7200),(2,2,'Authorized',6800),(3,1,'Declined',900),(4,1,'Error',200);
        INSERT INTO refund VALUES (1,'Settled',800),(1,'Settled',400),(1,'Pending',500),(1,'Failed',300)`);
    for (const net of ['6000','12800','6800']) {
        const { totals: [t], trend } = await salesFor();
        assert.deepEqual([t.orders,t.value,t.average,t.net,trend[0].net], [2,'14000','7000',net,net]);
        assert.equal((await row(salesSummary,[1,1])).payments[0].amount, net);
        assert.equal((await people()).members[0].value, net);
        if (net === '6000') await query("UPDATE payment SET state='Settled' WHERE id=2");
        if (net === '12800') await query("INSERT INTO refund VALUES (1,'Settled',6000)");
    }
});

test('cancelled balance, negative net, seller child, draft, active, unplaced, currency and channel', async () => {
    await query(`INSERT INTO "order"(id,"customerId","orderPlacedAt") SELECT i,1,'2026-12-02' FROM generate_series(1,8) i;
        UPDATE "order" SET state='Cancelled' WHERE id=1;
        UPDATE "order" SET type='Aggregate' WHERE id=2;
        UPDATE "order" SET type='Seller',"aggregateOrderId"=2 WHERE id=3;
        UPDATE "order" SET state='Draft' WHERE id=4;
        UPDATE "order" SET active=true WHERE id=5;
        UPDATE "order" SET "orderPlacedAt"=NULL WHERE id=6;
        UPDATE "order" SET "currencyCode"='EUR' WHERE id=7;
        UPDATE order_channels_channel SET "channelId"=2 WHERE "orderId"=8;
        INSERT INTO payment SELECT id,id,'Settled',100 FROM "order";
        INSERT INTO refund VALUES (1,'Settled',250),(2,'Settled',100)`);
    assert.deepEqual((await salesFor()).totals[0], { orders:1, value:'100', average:'100', paid:'200', refunded:'350', net:'-150' });
    assert.equal((await salesFor(dates,'EUR')).totals[0].net, '100');
    assert.equal((await people()).members[0].value, '-150');
});

test('all 115 orders, stable ties and pagination, unavailable variants, delivery excluded', async () => {
    await query(`INSERT INTO "order"(id,"orderPlacedAt") SELECT i,'2026-12-01'::timestamp + i*interval '1 hour' FROM generate_series(1,115) i;
        INSERT INTO order_line SELECT id,CASE WHEN id=1 THEN 1 ELSE 2+id%14 END,CASE WHEN id=1 THEN 200 ELSE 1 END FROM "order";
        UPDATE product_variant_channels_channel SET "channelId"=2 WHERE "productVariantId"=15`);
    assert.equal((await salesFor()).totals[0].orders, 115);
    const list = [...(await ranked()).slice(0,10), ...await ranked(null,10)];
    assert.equal(list.length, 15);
    assert.deepEqual([list[0].productId,list[0].units,list[0].value], [1,'200','20000']);
    assert.equal(new Set(list.map(x => x.productId)).size, 15);
    assert.equal(list.find(x => x.productId == null).name, 'Unavailable product');
    assert.deepEqual(await ranked(15), []);
    assert.deepEqual(await ranked(null,10), list.slice(10));
});

test('line promotion, prorated discount, tax and quote use historical data per variant', async () => {
    await query(`INSERT INTO "order"(id,"orderPlacedAt") VALUES (1,'2026-12-10');
        UPDATE product_variant SET "productId"=1 WHERE id=2;
        INSERT INTO order_line VALUES (1,1,2,1000,false,4,NULL,NULL,
            '[{"type":"PROMOTION","amount":-100},{"type":"DISTRIBUTED_ORDER_PROMOTION","amount":-200}]','[{"taxRate":10}]'),
            (1,2,2,100,false,2,501,2,'[]','[{"amount":50,"taxBase":501,"taxRate":10}]')`);
    const [p] = await ranked();
    assert.deepEqual([p.value,p.units,p.orders], ['2531','4','1']);
    assert.deepEqual((await ranked(1)).map(v => [v.sku,v.value]), [['sku-1','1980'],['sku-2','551']]);
});

test('first plus returning, within-period repeat, guest, no orders, overlaps and unattributed orders', async () => {
    await query(`INSERT INTO "order"(id,"customerId","orderPlacedAt") VALUES (1,1,'2026-12-01'),(2,1,'2026-12-02'),
        (3,2,'2025-10-01'),(4,2,'2026-12-05'),(5,NULL,'2026-12-06'),(6,4,'2026-12-06'),(7,5,'2026-12-06');
        INSERT INTO payment VALUES (1,1,'Settled',15000)`);
    const result = await people();
    const [t] = result.totals;
    assert.deepEqual([t.buyers,t.firstTime,t.returning,t.repeat,t.mean], [2,1,1,1,'7500']);
    assert.deepEqual([result.unattributed,result.none,result.one,result.repeat,result.high], ['3','1','0','2','1']);
    assert.deepEqual(result.members.map(x => x.registered), [true,false]);
    for (const [filter,ids] of Object.entries({ PERIOD:[1,2], FIRST:[1], RETURNING:[2], WITHIN:[1], NONE:[3], ONE:[], REPEAT:[1,2], HIGH:[1] })) {
        assert.deepEqual((await people(filter)).members.map(x => x.id), ids);
    }
    await query(`UPDATE "order" SET "orderPlacedAt"='2026-09-24 23:59' WHERE "customerId"=1`);
    assert.deepEqual((await people('INACTIVE')).members.map(x => x.id), [1]);
    assert.equal((await people('HIGH')).members[0].id, 1);
});

test('cohorts count day 30 inclusive after acquisition range, one millisecond late and one waiting', async () => {
    await query(`INSERT INTO "order"(id,"customerId","orderPlacedAt") VALUES (1,1,'2026-11-20'),(2,1,'2026-12-20'),
        (3,2,'2026-11-21'),(4,2,'2026-12-21 00:00:00.001'),(5,3,'2026-11-28')`);
    const r = await people('FIRST',period({start:'2026-11-18',end:'2026-11-29'},now));
    assert.deepEqual(r.retention, [{month:'2026-11',partial:true,retained:1,eligible:2,waiting:1}]);
    assert.equal(r.estimate, null);
    await query(`UPDATE "order" SET "orderPlacedAt"='2026-11-20' WHERE id=2`);
    assert.equal((await people('FIRST',period({days:90},now))).retention[0].retained, 1);
});

test('90-day sample minimum, zero balances, excluded endpoint and stable member pages', async () => {
    await query(`INSERT INTO customer SELECT generate_series(10,39);
        INSERT INTO customer_channels_channel SELECT id,1 FROM customer WHERE id>=10;
        INSERT INTO "order"(id,"customerId","orderPlacedAt") SELECT id,id,'2026-09-24 12:00' FROM customer WHERE id BETWEEN 10 AND 38;
        INSERT INTO "order"(id,"customerId","orderPlacedAt") VALUES (50,10,'2026-12-23 12:00');
        INSERT INTO payment VALUES (1,10,'Settled',30000),(2,50,'Settled',50000)`);
    assert.equal((await people()).estimate, null);
    await query(`INSERT INTO "order"(id,"customerId","orderPlacedAt") VALUES (39,39,'2026-09-24 12:00')`);
    const r = await people('INACTIVE');
    assert.deepEqual([r.sample,r.estimate], ['30','1000']);
    await query('UPDATE payment SET amount=30001 WHERE id=1');
    assert.equal(Number((await people()).estimate), 30001 / 30);
    assert.equal(r.members.length, 11);
    assert.equal((await people('INACTIVE',dates,10)).members[0].id, r.members[10].id);
});

test('positive line and idle boundary exclude empty, converted and draft bags', async () => {
    await query(`INSERT INTO "order"(id,active,"updatedAt") SELECT i,true,'2026-12-22 12:00' FROM generate_series(1,7) i;
        INSERT INTO order_line VALUES (1,1,1),(2,1,2),(2,2,1),(3,1,1),(4,1,0),(5,1,1),(6,1,1);
        UPDATE "order" SET "updatedAt"='2026-12-22 12:00:01' WHERE id=1;
        UPDATE "order" SET "updatedAt"='2026-12-01' WHERE id=2;
        UPDATE "order" SET state='Draft' WHERE id=5;
        UPDATE "order" SET active=false,"orderPlacedAt"=now() WHERE id=6`);
    assert.deepEqual(await row(bags,[1,'USD',now,24]), {active:'3',idle:'2',value:'200'});
    assert.equal((await row(bags,[1,'USD',now,25])).idle,'1');
});

test('Favorites suppress below three, exclude other channels and deleted customers, and reflect removal', async () => {
    await query(`INSERT INTO mudan_favorite VALUES (1,1,1),(1,1,2),(1,2,2),(1,4,2),(2,3,2),(1,5,2)`);
    assert.deepEqual(await query(favorites,[1,0]), []);
    await query('INSERT INTO mudan_favorite VALUES (1,3,2)');
    assert.deepEqual(await query(favorites,[1,0]), [{productId:2,name:'Item 2',savers:'3'}]);
    await query('DELETE FROM mudan_favorite WHERE "customerId"=2');
    assert.deepEqual(await query(favorites,[1,0]), []);
});

test('effective preference per current customer and medium respects withdrawal, reset and channel', async () => {
    await query(`INSERT INTO mudan_preference_event VALUES (1,1,1,'email',true),(2,1,1,'email',true),
        (3,1,1,'email',false),(4,1,2,'whatsapp',true),(5,1,2,'whatsapp',NULL),
        (6,1,3,'email',true),(7,2,1,'email',true)`);
    assert.deepEqual(await query(preferences,[1]), [
        {medium:'email',customers:'3',optedIn:'1',optedOut:'1',noChoice:'1'},
        {medium:'whatsapp',customers:'3',optedIn:'0',optedOut:'0',noChoice:'3'},
    ]);
});
