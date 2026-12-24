const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('node:module').createRequire(
    require('node:path').resolve(__dirname, '../apps/server/package.json'),
);
process.env.TS_NODE_PROJECT = load.resolve('./tsconfig.json');
load('ts-node/register/transpile-only');
const { buildPages, homeSources, change, initial, catalogSql, assetsSql } = load('./src/plugins/seo/catalog.ts');
const { SeoService } = load('./src/plugins/seo/seo.plugin.ts');

const product = {
    id: '1',
    kind: 'product',
    name: 'Hodan',
    slug: 'hodan',
    locale: 'en',
    available: true,
    image: '1',
    alt: 'Merlot',
    description: '<p>Crepe &amp; cotton</p>',
};
const translated = { ...product, locale: 'so', slug: 'cabaayad', description: 'Kareeb' };
const assets = [
    { id: '1', url: 'catalog.webp' },
    { id: '2', url: 'header.webp' },
];
const override = { title: 'Custom', description: 'An edit', imageId: '2' };
const edit = { channel: '1', key: 'product:1:en', revision: 0, value: override };

test('localized slugs link reciprocally by entity and overrides stay in their own language', () => {
    const [en, so] = buildPages([product, translated], assets, { ...initial, overrides: { [edit.key]: override } });
    assert.equal(en.path, '/en/product/hodan');
    assert.equal(so.path, '/so/product/cabaayad');
    for (const row of [en, so]) {
        assert.equal(row.en, en.path);
        assert.equal(row.so, so.path);
        assert.deepEqual(row.issues, []);
    }
    assert.equal(en.title, 'Custom | MUDAN');
    assert.equal(en.image, 'header.webp');
    assert.equal(en.description, 'An edit');
    assert.equal(so.description, 'Kareeb');
    assert.equal(so.image, 'catalog.webp');
    assert.equal(en.automatic, 'Crepe & cotton');
});

test('invalid, untranslated and duplicate paths cannot become alternates', () => {
    for (const change of [
        { name: '' },
        { slug: undefined },
        { slug: '../cart' },
        { slug: 'a?utm=one' },
        { available: false },
    ]) {
        const [en, so] = buildPages([product, { ...translated, ...change }], assets, initial);
        assert.ok(en.eligible);
        assert.equal(en.so, undefined);
        assert.equal(so.eligible, false);
    }
    const rows = buildPages([product, { ...product, id: '2' }, translated], assets, initial);
    assert.deepEqual(
        rows.map((r) => r.eligible),
        [false, false, true],
    );
    assert.equal(rows[2].en, undefined);
    assert.match(rows[0].issues.join(' '), /duplicate canonical/);
});

test('audit flags duplicate titles, missing images and description fallbacks', () => {
    const rows = buildPages([product, { ...product, id: '2', slug: 'second', description: '' }], [], initial);
    assert.match(rows[0].issues.join(' '), /Duplicate title/);
    assert.match(rows[1].issues.join(' '), /Choose a page image/);
    assert.ok(rows[1].description.includes(initial.defaults.en));
    const [missing] = buildPages([product], assets.slice(0, 1), { ...initial, overrides: { [edit.key]: override } });
    assert.equal(missing.image, 'catalog.webp');
    assert.match(missing.issues.join(' '), /missing social image/);
});

test('unpublished home content is excluded and the Somali page needs actual copy', () => {
    const page = {
        published: true,
        bannerVisible: true,
        desktopId: '1',
        mobileId: '2',
        title: 'Dune',
        eyebrow: 'Today',
        tagline: 'New',
        alt: 'Dune',
        actionLabel: 'Shop',
        target: '/search',
        featuredHeading: 'Featured',
        featuredIds: [],
        lookLabel: 'Pair',
        lookDescription: 'Scarf',
        look: [],
    };
    assert.deepEqual(homeSources({ ...page, published: false }, assets), []);
    assert.deepEqual(homeSources({}, assets), []);
    const [en, so] = buildPages(homeSources(page, assets), assets, initial);
    assert.equal(en.path, '/en');
    assert.equal(en.so, undefined);
    assert.equal(so.eligible, false);
});

test('a broken campaign is excluded while the homepage retains its shop-all fallback', () => {
    const home = { ...product, kind: 'home', id: '0', target: '/campaigns/edit' };
    const campaign = { ...product, kind: 'campaigns', slug: 'edit', target: '/product/missing' };
    const [first, second] = buildPages([home, campaign], assets, initial);
    assert.ok(first.eligible);
    assert.match(first.issues.join(' '), /destination/);
    assert.equal(second.eligible, false);
    assert.ok(buildPages([{ ...campaign, target: '/search' }], assets, initial)[0].eligible);
});

test('settings accept only localized text, channel image IDs and one of each template field', () => {
    const site = { ...edit, key: 'site', value: initial.defaults };
    assert.ok(change.safeParse(site).success);
    assert.ok(change.safeParse(edit).success);
    for (const template of ['{brand}', '{title} {title} {brand}', '{title} {brand} {price}']) {
        assert.equal(change.safeParse({ ...site, value: { ...site.value, template } }).success, false);
    }
    for (const invalid of [
        { title: '<b>Text</b>' },
        { description: 'x'.repeat(321) },
        { imageId: 'https://example.invalid' },
        { canonical: '/cart' },
        { title: 'two\nlines' },
    ]) {
        assert.equal(change.safeParse({ ...edit, value: { ...override, ...invalid } }).success, false);
    }
    assert.equal(change.safeParse({ ...edit, key: 'account:1:en' }).success, false);
});

// Exercise the registered service with a synthetic channel and a memory-only SettingsStore.
function fixture() {
    const ctx = {
        activeUserId: 1,
        apiType: 'admin',
        session: { id: 3, apiType: 'admin' },
        channelId: 1,
        userHasAllPermissions: (grants) => grants.every((p) => ['ReadCatalog', 'ReadSeo', 'ManageSeo'].includes(p)),
    };
    let state = initial;
    const db = { getRepository: () => ({ query: async () => [{ id: 1 }] }) };
    const store = {
        set: async (_ctx, key, value) => {
            assert.equal(key, 'mudanSeo.metadata');
            state = value;
            return { result: true };
        },
    };
    const service = new SeoService(db, store, {});
    service.snapshot = async () => ({ settings: state, images: assets, pages: buildPages([product], assets, state) });
    return { ctx, service };
}

test('saving and clearing an override preserves defaults and rejects a stale revision', async () => {
    const { ctx, service } = fixture();
    await service.save(ctx, edit);
    assert.equal((await service.snapshot()).pages[0].title, 'Custom | MUDAN');
    await assert.rejects(service.save(ctx, edit), /Refresh/);
    await service.save(ctx, { ...edit, revision: 1, value: { title: '', description: '', imageId: '' } });
    const { settings, pages } = await service.snapshot();
    assert.deepEqual(settings, { ...initial, revision: 2 });
    assert.equal(pages[0].title, 'Hodan | MUDAN');
});

test('the editor checks staff permissions, channel, eligible records and assets before writing', async () => {
    const { ctx, service } = fixture();
    const viewer = { ...ctx, userHasAllPermissions: (grants) => !grants.includes('ManageSeo') };
    await service.access(viewer);
    await assert.rejects(service.save(viewer, edit));
    await assert.rejects(service.save({ ...ctx, apiType: 'shop' }, edit));
    await assert.rejects(service.save(ctx, { ...edit, channel: '2' }));
    await assert.rejects(service.save(ctx, { ...edit, key: 'product:2:en' }));
    await assert.rejects(service.save(ctx, { ...edit, value: { ...override, imageId: '3' } }));
    assert.deepEqual((await service.snapshot()).settings, initial);
});

test('PostgreSQL respects publication windows, channel assignments, visibility and saleable variants', async () => {
    const db = await require('./fixture-db.cjs')();
    try {
        await db.query(`
            CREATE TABLE product (id int, enabled boolean, "deletedAt" timestamp, "updatedAt" timestamp,
                "customFieldsImagealt" text,"featuredAssetId" int);
            CREATE TABLE product_channels_channel ("productId" int,"channelId" int);
            CREATE TABLE product_translation ("baseId" int,"languageCode" text,slug text,name text,
                description text,"updatedAt" timestamp,"customFieldsLocalalt" text);
            CREATE TABLE product_variant (id int,"productId" int,enabled boolean,"updatedAt" timestamp,"deletedAt" timestamp);
            CREATE TABLE product_variant_channels_channel ("productVariantId" int,"channelId" int);
            CREATE TABLE collection (id int,"isRoot" boolean,"isPrivate" boolean,"updatedAt" timestamp,"featuredAssetId" int);
            CREATE TABLE collection_channels_channel ("collectionId" int,"channelId" int);
            CREATE TABLE collection_translation (LIKE product_translation);
            CREATE TABLE mudan_campaign (id int,"channelId" int, slug text, "assetId" int, mode text,
                "startsAt" timestamptz, "endsAt" timestamptz, en jsonb, so jsonb, destination text);
            CREATE TABLE asset (id int, preview text, type text);
            CREATE TABLE asset_channels_channel ("assetId" int,"channelId" int);
            CREATE TABLE asset_translation ("baseId" int, "languageCode" text, name text);
            INSERT INTO asset VALUES (1,'preview/photo','IMAGE'), (2,'preview/video','VIDEO'), (3,'preview/other','IMAGE');
            INSERT INTO asset_channels_channel VALUES(1,1),(2,1),(3,2);
            INSERT INTO product SELECT n,n<>2,CASE WHEN n=3 THEN now() END,now(),'Alt',1 FROM generate_series(1,6) n;
            INSERT INTO product_channels_channel SELECT id,CASE WHEN id=6 THEN 2 ELSE 1 END FROM product;
            INSERT INTO product_variant SELECT id,id,id<>4,now(),NULL FROM product;
            INSERT INTO product_variant_channels_channel SELECT id,CASE WHEN id=5 THEN 2 ELSE 1 END FROM product;
            INSERT INTO product_translation SELECT id,l,'p'||id,'P'||id,'Text',now(),'Alt'
                FROM product CROSS JOIN unnest(ARRAY['en','so']) l;
            INSERT INTO collection VALUES (1,false,false,now(),1),(2,true,false,now(),1),(3,false,true,now(),1);
            INSERT INTO collection_channels_channel SELECT id,1 FROM collection;
            INSERT INTO collection_translation SELECT id,'en','c'||id,'C'||id,'Text',now(),'Alt' FROM collection;
            INSERT INTO mudan_campaign SELECT n,CASE WHEN n=6 THEN 2 ELSE 1 END, 'edit'||n,1,
                CASE n WHEN 2 THEN 'Draft' WHEN 3 THEN 'Paused' ELSE 'Enabled' END,
                now()+CASE WHEN n=4 THEN 1 ELSE -2 END*interval '1 day',
                now()+CASE WHEN n=5 THEN -1 ELSE 2 END*interval '1 day',
                '{"title":"Edit"}','{"title":"Xulasho"}',CASE n WHEN 7 THEN '/product/p2' ELSE '/product/p1' END
                FROM generate_series(1,7) n;
        `);
        const files = (await db.query(assetsSql, [1])).rows;
        assert.deepEqual(
            files.map((f) => f.id),
            ['1'],
        );
        const sources = (await db.query(catalogSql, [1])).rows;
        const pages = buildPages(sources, assets, initial).filter((r) => r.eligible);
        assert.deepEqual(pages.map((p) => p.path).sort(), [
            '/en/campaigns/edit1',
            '/en/collection/c1',
            '/en/product/p1',
            '/so/campaigns/edit1',
            '/so/product/p1',
        ]);
    } finally {
        await db.query('ROLLBACK');
        await db.end();
    }
});
