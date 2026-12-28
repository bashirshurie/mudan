import { DataSource } from 'typeorm';
import type { VendureConfig } from '@vendure/core';

const history = [
    'Init1797852406959',
    'Catalog1797854759868',
    'Bilingual1797869900000',
    'Favorites1797970000000',
    'CustomerCare1798000000000',
    'Campaigns1798010000000',
    'OrderContact1798400000000',
];

// The server and the worker must both refuse an unknown cluster before Vendure starts.
export async function verifyLocalDatabase(config: VendureConfig, beforeMigration = false): Promise<void> {
    const db = config.dbConnectionOptions;
    const expected = process.env.DB_CLUSTER_ID;
    if (db.type !== 'postgres' || db.host !== '127.0.0.1' || db.port !== 55434 ||
        db.database !== 'mudan' || db.username !== 'mudan_app' ||
        db.schema !== 'public' || db.synchronize !== false ||
        !expected || !/^[0-9]{1,20}$/.test(expected) || !db.password) {
        throw new Error('Configure the local MUDAN database and cluster ID before startup.');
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
            current_setting('server_version_num') AS version,
            current_setting('is_superuser') AS privileged
            FROM pg_catalog.pg_control_system()`);
        if (row.id !== expected || row.host !== db.host || row.port !== db.port ||
            row.db !== db.database || row.role !== db.username || row.version !== '180007' || row.privileged !== 'off') {
            throw new Error('Refusing an unexpected local PostgreSQL instance.');
        }
        const [state] = await check.query(`SELECT
            (SELECT string_agg(name, ',' ORDER BY id) FROM public.migrations) AS history,
            EXISTS (SELECT FROM public.administrator a
                JOIN public."user" u ON u.id = a."userId"
                JOIN public.user_roles_role ur ON ur."userId" = u.id
                JOIN public.role r ON ur."roleId" = r.id
                WHERE a."deletedAt" IS NULL AND u."deletedAt" IS NULL
                AND r.code = '__super_admin_role__' AND u.identifier = $1) AS initialized,
            to_regclass('public.mudan_campaign') IS NOT NULL AS campaigns,
            to_regclass('public.mudan_campaign_link') IS NOT NULL AS links,
            (SELECT CASE WHEN data_type = 'character varying' AND character_maximum_length = 180
                AND is_nullable = 'YES' AND column_default IS NULL THEN 'ready' ELSE 'invalid' END
                FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'order'
                AND column_name = 'customFieldsContactemail') AS contact,
            to_regclass('public.mudan_favorite') IS NOT NULL AS favorites,
            to_regclass('public.mudan_follow_up') IS NOT NULL AND
            to_regclass('public.mudan_preference_event') IS NOT NULL AND
            EXISTS (SELECT FROM pg_trigger WHERE tgrelid = 'public.customer'::regclass
                AND tgname = 'mudan_contact_changed' AND tgenabled = 'O') AS care`, [process.env.SUPERADMIN_USERNAME]);
        const ready = state.history === history.join(',') && state.contact === 'ready';
        const previous = beforeMigration && state.contact === null &&
            state.history === history.slice(0,-1).join(',');
        if (!state.initialized || !state.favorites || !state.care || !state.campaigns || !state.links || !(ready || previous)) {
            throw new Error('Expected the MUDAN administrator, Favorites, customer care, campaigns and reviewed order contact migration history.');
        }
    } finally {
        await check.destroy();
    }
}
