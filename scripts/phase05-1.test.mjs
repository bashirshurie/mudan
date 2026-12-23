// Run against a dedicated loopback PostgreSQL 18.7 lab only. The transaction
// rolls back the entire fixture schema, including the trigger function.
import assert from 'node:assert/strict';
import {before, after, test} from 'node:test';
import {createRequire} from 'node:module';
import {salesSummary} from '../apps/server/src/plugins/crm/sales.ts';
import {CustomerCare1798000000000} from '../apps/server/src/migrations/1798000000000-customer-care.ts';

const {Client} = createRequire(new URL('../apps/server/package.json', import.meta.url))('pg');
const client = new Client({
    host: '127.0.0.1', port: 55451, database: 'mudan_test_051', user: 'lab_owner',
    password: process.env.MUDAN_TEST_DB_PASSWORD,
});
const rows = async (sql, args) => (await client.query(sql, args)).rows;
const summary = async id => (await rows(salesSummary, [id, 1]))[0];

before(async () => {
    await client.connect();
    const [db] = await rows(`SELECT current_database() AS name, inet_server_port() AS port,
        system_identifier::text AS pin, current_setting('server_version_num') AS version
        FROM pg_catalog.pg_control_system()`);
    assert.deepEqual(db, {name: 'mudan_test_051', port: 55451, pin: process.env.MUDAN_TEST_CLUSTER_ID, version: '180007'});
    await client.query(`BEGIN;
        CREATE SCHEMA care_fixture;
        SET LOCAL search_path = care_fixture, pg_catalog;
        CREATE TABLE customer (id int PRIMARY KEY, "emailAddress" text, "phoneNumber" text);
        CREATE TABLE administrator (id int PRIMARY KEY);
        CREATE TABLE "user" (id int PRIMARY KEY);
        CREATE TABLE channel (id int PRIMARY KEY);
        CREATE TABLE "order" (id int, "customerId" int, state text, "currencyCode" text,
            active boolean DEFAULT false, "orderPlacedAt" timestamp DEFAULT now(), code text,
            type text DEFAULT 'Regular', "aggregateOrderId" int);
        CREATE TABLE order_channels_channel ("orderId" int, "channelId" int);
        CREATE TABLE order_line ("orderId" int);
        CREATE TABLE payment (id int, "orderId" int, state text, amount int);
        CREATE TABLE refund ("paymentId" int, state text, total int);
        INSERT INTO "order"(id,"customerId",state,"currencyCode") VALUES
            (1,1,'PaymentSettled','USD'), (2,1,'PaymentAuthorized','USD'),
            (3,2,'Cancelled','USD'), (4,3,'Draft','USD'), (5,3,'AddingItems','USD'),
            (6,4,'Delivered','USD'), (7,4,'Delivered','EUR'), (8,4,'Delivered','USD'),
            (9,5,'Delivered','USD'), (10,5,'Delivered','USD');
        UPDATE "order" SET active = true, "orderPlacedAt" = NULL WHERE id=5;
        UPDATE "order" SET type='Aggregate' WHERE id=9;
        UPDATE "order" SET type='Seller', "aggregateOrderId"=9 WHERE id=10;
        INSERT INTO order_channels_channel SELECT id, CASE id WHEN 8 THEN 2 ELSE 1 END FROM "order";
        INSERT INTO order_line VALUES (1),(1),(2);
        INSERT INTO payment VALUES (1,1,'Settled',7200),(2,2,'Authorized',6800),(3,1,'Declined',7200),
            (4,1,'Error',7200),(5,3,'Settled',2000),(6,4,'Settled',500),(7,5,'Settled',500),
            (8,6,'Settled',4500),(9,7,'Settled',3200),(10,8,'Settled',9000),
            (11,9,'Settled',2500),(12,10,'Settled',2500);
        INSERT INTO refund VALUES (1,'Settled',800),(1,'Settled',400),(1,'Failed',200),
            (1,'Pending',200),(5,'Settled',1500),(8,'Settled',4500);
        INSERT INTO customer VALUES (1,'test@example.invalid','123456789');
        INSERT INTO administrator VALUES (1);
        INSERT INTO "user" VALUES (1);
        INSERT INTO channel VALUES (1),(2);
    `);
    await new CustomerCare1798000000000().up(client);
});

after(async () => {
    try { await client.query('ROLLBACK'); } finally { await client.end(); }
});

test('no purchases, drafts and active bags have no sales or receipts', async () => {
    for (const id of [3, 99]) assert.deepEqual(await summary(id), {count: 0, latest: null, payments: []});
});

test('two lines, retries, two refunds and authorized cash reconcile once', async () => {
    const sales = await summary(1);
    assert.equal(sales.count, 2);
    assert.equal(sales.latest.id, 2);
    assert.deepEqual(sales.payments, [{currencyCode: 'USD', amount: '6000'}]);
    await rows("UPDATE payment SET state='Settled' WHERE id=2");
    assert.equal((await summary(1)).payments[0].amount, '12800');
});

test('cancellation preserves the original settlement and refund', async () => {
    assert.deepEqual(await summary(2), {count: 0, latest: null, payments: [{currencyCode: 'USD', amount: '500'}]});
});

test('full refunds, separate currencies and another channel', async () => {
    const sales = await summary(4);
    assert.equal(sales.count, 2);
    assert.deepEqual(sales.payments, [{currencyCode: 'EUR', amount: '3200'}, {currencyCode: 'USD', amount: '0'}]);
});

test('aggregate and seller lines represent a single purchase', async () => {
    const sales = await summary(5);
    assert.equal(sales.count, 1);
    assert.equal(sales.payments[0].amount, '2500');
});

test('contact edits invalidate only the affected medium in every channel, even if reversed', async () => {
    await rows(`INSERT INTO mudan_preference_event ("customerId","channelId",medium,"after","actorId",source,"noticeVersion")
        VALUES (1,1,'email',true,1,'profile','v1'),(1,2,'email',true,1,'profile','v1'),(1,1,'whatsapp',true,1,'profile','v1')`);
    for (const value of ['new@example.invalid','test@example.invalid']) {
        await rows('UPDATE customer SET "emailAddress"=$1', [value]);
    }
    const changes = await rows(`SELECT medium,"before","after" FROM mudan_preference_event WHERE source='contact_change'`);
    assert.equal(changes.length, 2);
    assert.ok(changes.every(c => c.medium === 'email' && c.before && c.after === null));
});

test('a duplicate cannot create a second open task', async () => {
    const insert = `INSERT INTO mudan_follow_up ("customerId","channelId","creatorId","actorId",subject,"dueDate")
        VALUES (1,1,1,1,$1,'2026-12-23') ON CONFLICT DO NOTHING RETURNING id`;
    assert.equal((await rows(insert, ['Sizing'])).length, 1);
    assert.equal((await rows(insert, ['sizing'])).length, 0);
});

test('the end of the Mogadishu day occurs at 21:00 UTC', async () => {
    const dates = await rows(`SELECT (instant AT TIME ZONE 'Africa/Mogadishu')::date::text AS day
        FROM (VALUES ('2026-12-23 20:59:59Z'::timestamptz), ('2026-12-23 21:00Z'), ('2026-12-24 00:00Z')) t(instant)`);
    assert.deepEqual(dates.map(d => d.day), ['2026-12-23','2026-12-24','2026-12-24']);
});
