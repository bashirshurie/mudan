// One launcher-owned process per service. Only dev Vendure uses a replaceable child.
const fs = require('node:fs');
const path = require('node:path');
const {fork} = require('node:child_process');
const {createRequire} = require('node:module');
const {pathToFileURL} = require('node:url');

const [service, mode, id] = process.argv.slice(2);
const dev = mode === 'dev';
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'apps', service === 'storefront' ? 'storefront' : 'server');
const load = createRequire(path.join(dir, 'package.json'));
const vendure = service === 'server' || service === 'worker';
if ((!vendure && !['dashboard', 'storefront'].includes(service)) || !/^[a-f0-9]{32}$/.test(id)) {
    throw new Error('Start with MUDAN.ps1');
}
process.chdir(dir);
process.env.NODE_ENV = dev ? 'development' : 'production';
process.env.VENDURE_DISABLE_TELEMETRY = 'true';
process.env.NEXT_TELEMETRY_DISABLED = '1';
const marker = path.join(root, '.local', 'run', id);
const unready = () => fs.rmSync(marker + '.ready', {force: true});
const ready = () => fs.writeFileSync(marker + '.ready', String(process.pid));

async function startService() {
    if (vendure) {
        if (dev) load('ts-node/register/transpile-only');
        const file = service === 'server' ? 'index' : 'index-worker';
        const entry = dev ? './src/' + file + '.ts' : './dist/' + file + '.js';
        const result = await load(entry).startup;
        if (!result) throw new Error('Vendure startup failed');
        return () => (service === 'worker' ? result.app : result).close();
    }
    if (service === 'dashboard') {
        const vite = await import(pathToFileURL(load.resolve('vite')).href);
        const server = await vite.createServer({root: dir});
        await server.listen();
        return () => server.close();
    }
    // Use Next's own HTTP server and its request-draining shutdown handler on Windows.
    if (dev) {
        // Mirror the Next 16 dev CLI. Route modules otherwise expect production manifests.
        process.env.__NEXT_DEV_SERVER = '1';
        process.env.TURBOPACK = 'auto';
    } else {
        delete process.env.__NEXT_DEV_SERVER;
    }
    const {startServer} = load('next/dist/server/lib/start-server');
    await startServer({dir, hostname: '127.0.0.1', port: 3001, isDev: dev, allowRetry: false});
    return () => {
        if (!process.emit('SIGTERM', 'SIGTERM')) throw new Error('Missing Next shutdown handler');
        return new Promise(() => {}); // Next exits after closing the server and flushing traces.
    };
}

function fail(error) {
    console.error('Service failed:', error.message);
    process.exit(1);
}

async function run() {
    if (process.send) {
        const started = startService();
        process.once('disconnect', async () => {
            await (await started)();
            process.exit(0);
        });
        await started;
        if (process.connected) process.send('ready');
        return;
    }

    process.on('exit', unready);
    let stopping = false;
    let close;
    if (dev && vendure) {
        let child, timer;
        function launch() {
            child = fork(__filename, process.argv.slice(2), {cwd: dir, windowsHide: true});
            child.on('message', message => { if (message === 'ready') ready(); });
            child.once('exit', unready);
        }
        async function drain() {
            if (child.exitCode !== null || child.signalCode !== null) return;
            const done = new Promise(resolve => child.once('exit', resolve));
            if (child.connected) child.disconnect();
            await done;
        }
        launch();
        let reload = Promise.resolve();
        const watcher = fs.watch('src', {recursive: true}, (_, file) => {
            if (!file?.endsWith('.ts') || /(^|[\\/])(gql|dashboard)[\\/]/.test(file)) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
                reload = reload.then(async () => {
                    unready();
                    await drain();
                    if (!stopping) launch();
                }).catch(fail);
            }, 600);
        });
        close = async () => {
            watcher.close();
            clearTimeout(timer);
            await reload;
            await drain();
        };
    } else {
        const started = startService();
        close = async () => (await started)();
        started.then(() => { if (!stopping) ready(); }).catch(fail);
    }
    const poll = setInterval(() => {
        if (!fs.existsSync(marker + '.stop')) return;
        stopping = true;
        clearInterval(poll);
        unready();
        close().then(() => process.exit(0)).catch(fail);
    }, 300);
}
run().catch(fail);
