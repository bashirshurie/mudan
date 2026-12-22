import { DataSource } from 'typeorm';
import type { VendureConfig } from '@vendure/core';

const history = [
    'Init1797852406959',
    'Catalog1797854759868',
    'Bilingual1797869900000',
    'Favorites1797970000000',
];

// The server and the worker must both refuse an unknown cluster before Vendure starts.
export async function verifyLocalDatabase(config: VendureConfig): Promise<void> {
    const db = config.dbConnectionOptions;
    const expected = process.env.DB_CLUSTER_ID;
    if (db.type !== 'postgres' || db.host !== '127.0.0.1' || db.port !== 55434 ||
        db.database !== 'mudan_dev' || db.username !== 'mudan_dev_owner' ||
        db.schema !== 'public' || db.synchronize !== false ||
        !expected || !/^[0-9]{1,20}$/.test(expected) || !db.password) {
        throw new Error('Configure the dedicated development database and cluster ID before startup.');
    }

    // Do not load entities or run migrations during identification.
    const check = new DataSource({
        type: 'postgres', host: db.host, port: db.port, database: db.database,
        username: db.username, password: db.password, synchronize: false,
        extra: { connectionTimeoutMillis: 5000, options: '-c default_transaction_read_only=on' },
    });
    await check.initialize();
    try {
        const [row] = await check.query(`SELECT
            system_identifier::text AS id,
            host(inet_server_addr()) AS host, inet_server_port() AS port,
            current_database() AS db, current_user AS role,
            current_setting('server_version_num') AS version
            FROM pg_catalog.pg_control_system()`);
        if (row.id !== expected || row.host !== db.host || row.port !== db.port ||
            row.db !== db.database || row.role !== db.username || row.version !== '180007') {
            throw new Error('Refusing an unexpected local PostgreSQL instance.');
        }
        const [state] = await check.query(`SELECT
            (SELECT string_agg(name, ',' ORDER BY id) FROM public.migrations) AS history,
            EXISTS (SELECT FROM public.administrator) AS initialized,
            to_regclass('public.mudan_favorite') IS NOT NULL AS favorites`);
        if (!state.initialized || !state.favorites || state.history !== history.join(',')) {
            throw new Error('Expected a populated Phase 04.2 development database with four migrations.');
        }
    } finally {
        await check.destroy();
    }
}
