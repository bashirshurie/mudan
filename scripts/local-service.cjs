// Only MUDAN.ps1 owns the service processes, log files and readiness records.
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const {parseEnv} = require('node:util');

const [service, id] = process.argv.slice(2);
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'apps', service === 'storefront' ? 'storefront' : 'server');
const load = createRequire(path.join(dir, 'package.json'));
const marker = path.join(root, '.local', 'run', id || '');
const unready = () => fs.rmSync(marker + '.ready', {force: true});

process.chdir(dir);
process.env.NODE_ENV = 'production';
process.env.VENDURE_DISABLE_TELEMETRY = 'true';
process.env.NEXT_TELEMETRY_DISABLED = '1';

async function startService() {
    if (service !== 'storefront') {
        process.env.MUDAN_LOCAL_LAUNCH = service;
        const entry = service === 'server' ? './dist/index.js' : './dist/index-worker.js';
        const result = await load(entry).startup;
        if (!result) throw new Error('Vendure startup failed');
        return () => (service === 'worker' ? result.app : result).close();
    }
    // Next's Windows shutdown handler drains requests and exits after flushing traces.
    delete process.env.__NEXT_DEV_SERVER;
    const {startServer} = load('next/dist/server/lib/start-server');
    await startServer({dir, hostname: '127.0.0.1', port: 3001, isDev: false, allowRetry: false});
    return () => {
        if (!process.emit('SIGTERM', 'SIGTERM')) throw new Error('Missing Next shutdown handler');
        return new Promise(() => {});
    };
}

async function run() {
    if (service === 'settings' || service === 'check') {
        const shop = parseEnv(fs.readFileSync(path.join(root, 'apps/storefront/.env.local'), 'utf8'));
        if ((shop.MUDAN_SITE_MODE ?? 'local') !== 'local' || process.env.MUDAN_SITE_MODE && process.env.MUDAN_SITE_MODE !== 'local' ||
            shop.VENDURE_SHOP_API_URL !== 'http://127.0.0.1:3000/shop-api' ||
            !['http://localhost:3001', 'http://127.0.0.1:3001'].includes(shop.NEXT_PUBLIC_SITE_URL) ||
            shop.VENDURE_CHANNEL_TOKEN !== '__default_channel__' || !shop.REVALIDATION_SECRET) {
            throw new Error('Check the permanent storefront settings in apps/storefront/.env.local');
        }
        if (service === 'check') {
            const {config} = load('./dist/vendure-config.js');
            await load('./dist/local-database.js').verifyLocalDatabase(config);
            console.log('Verified PostgreSQL identity, administrator and seven migrations.');
        }
        return;
    }
    if (!['server', 'worker', 'storefront'].includes(service) || !/^[a-f0-9]{32}$/.test(id)) {
        throw new Error('Start with MUDAN.ps1');
    }
    process.on('exit', unready);
    const close = await startService();
    fs.writeFileSync(marker + '.ready', String(process.pid));
    const poll = setInterval(() => {
        if (!fs.existsSync(marker + '.stop')) return;
        clearInterval(poll);
        unready();
        Promise.resolve().then(close).then(() => process.exit(0)).catch(fail);
    }, 300);
}

function fail(error) {
    console.error('Service failed:', error.message);
    process.exit(1);
}
run().catch(fail);
