// Exercise the production entry points that depend on the security overrides.
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const {resolve} = require('node:path');
const {test} = require('node:test');

const server = createRequire(resolve(__dirname, '../apps/server/package.json'));
const core = createRequire(server.resolve('@vendure/core'));
const email = createRequire(server.resolve('@vendure/email-plugin'));

test('Vendure migration discovery, scalar conversion and CSV parsing', async () => {
    const pattern = resolve(__dirname, '../apps/server/src/migrations/*.ts').replaceAll('\\', '/');
    const glob = createRequire(core.resolve('typeorm'))('glob');
    assert.ok(glob.sync(pattern).some(file => file.endsWith('1797852406959-init.ts')));
    assert.equal(typeof core('@graphql-tools/utils').rewireTypes, 'function');
    const {GraphQLJSON, GraphQLDateTime} = core('graphql-scalars');
    assert.deepEqual(GraphQLJSON.serialize({price: 0}), {price: 0});
    assert.equal(GraphQLDateTime.parseValue('2026-01-01T00:00:00Z').getUTCFullYear(), 2026);
    const {parse} = core('csv-parse');
    const rows = await new Promise((resolveRows, reject) => {
        parse('sku,price\n"one, two", 42', {trim: true, relax_column_count: true},
            (err, rows) => err ? reject(err) : resolveRows(rows));
    });
    assert.deepEqual(rows[1], ['one, two', '42']);
});

test('MJML selects and styles a nested element and Nodemailer renders locally', async () => {
    const mjml = email('mjml');
    const result = await mjml(`<mjml>
        <mj-head><mj-style inline="inline">.notice b { color: #57182b; }</mj-style></mj-head>
        <mj-body><mj-section><mj-column>
            <mj-text css-class="notice"><b>Order received</b></mj-text>
        </mj-column></mj-section></mj-body>
    </mjml>`);
    assert.deepEqual(result.errors, []);
    assert.match(result.html, /<b [^>]*style="[^"]*color:\s*#57182b[^"]*"[^>]*>Order received<\/b>/i);
    const transport = email('nodemailer').createTransport({streamTransport: true, buffer: true});
    const message = await transport.sendMail({
        from: 'store@example.invalid', to: 'test@example.invalid', subject: 'Receipt', html: result.html,
    });
    assert.match(message.message.toString(), /Subject: Receipt/);
});