// One native database. Fixtures are visible only to this transaction and never resolve public tables.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {createRequire} = require('node:module');
const path = require('node:path');
const {parseEnv} = require('node:util');
const root = path.resolve(__dirname, '..');
const {Client} = createRequire(path.join(root, 'apps/server/package.json'))('pg');

module.exports = async function openFixture() {
    const env = parseEnv(readFileSync(path.join(root, 'apps/server/.env'), 'utf8'));
    assert.deepEqual([env.DB_HOST, env.DB_PORT, env.DB_NAME, env.DB_USERNAME, env.DB_SCHEMA],
        ['127.0.0.1', '55434', 'mudan', 'mudan_app', 'public']);
    assert.match(env.DB_CLUSTER_ID, /^\d{1,20}$/);
    const info = execFileSync(path.join(root, '.local/pgsql/bin/pg_controldata.exe'),
        [path.join(root, '.local/private/primary')], {encoding: 'utf8', windowsHide: true});
    const pins = info.split(/\r?\n/).filter(line => line.startsWith('Database system identifier:'));
    assert.deepEqual(pins.map(line => line.split(':')[1].trim()), [env.DB_CLUSTER_ID]);
    const client = new Client({
        host: env.DB_HOST, port: Number(env.DB_PORT), database: env.DB_NAME,
        user: env.DB_USERNAME, password: env.DB_PASSWORD, connectionTimeoutMillis: 5000,
    });
    await client.connect();
    try {
        const [actual] = (await client.query(`SELECT current_database() db, current_user AS role,
            inet_server_port() port, host(inet_server_addr()) host, system_identifier::text pin,
            current_setting('server_version_num') version, current_setting('is_superuser') privileged
            FROM pg_catalog.pg_control_system()`)).rows;
        assert.deepEqual(actual, {db: 'mudan', role: 'mudan_app', port: 55434, host: '127.0.0.1',
            pin: env.DB_CLUSTER_ID, version: '180007', privileged: 'off'});
        await client.query(`BEGIN;
            SET LOCAL lock_timeout = '5s';
            CREATE SCHEMA mudan_fixture;
            SET LOCAL search_path = mudan_fixture, pg_catalog;`);
        const [scope] = (await client.query(`SELECT current_schema() AS name,
            to_regclass('customer') IS NULL AND to_regclass('"order"') IS NULL AS isolated`)).rows;
        assert.deepEqual(scope, {name: 'mudan_fixture', isolated: true});
        return client;
    } catch (error) {
        await client.end(); // Closing without committing also rolls back.
        throw error;
    }
};
