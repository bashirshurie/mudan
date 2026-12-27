// Run from the consolidated workspace. No imports, schema changes or replacement of records.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {isDeepStrictEqual: equal} = require('node:util');
const names = require('./phase09-names.json');
const home = require('../../catalog/homepage.json');
const journal = '.local/private/phase09-1-content.json';
const descriptions = [
    'Explore classic crepe, floral embroidery and wrap styles. Compare colours and sizes across the abaya collection.',
    'Ka dhex dooro cabaayado kareeb ah, kuwo ubaxyo lagu xardhay iyo kuwo la isku duubo. Isbarbar dhig midabbada iyo cabbirrada.',
    'Compare tailored, brushed, longline and short trench jackets. Choose a colour and size for each style.',
    'Isbarbar dhig jaakadaha dhaadheer, kuwa gaagaaban iyo kuwa sida gaarka ah loo tolay. Dooro midab iyo cabbir.',
    'Explore chiffon, modal and satin garbasaar. Compare lengths, finishes and colours before choosing your scarf.',
    'Ka dhex dooro garbasaar shiifoon, moodaal iyo saatan ah. Isbarbar dhig dhererka, ballaca iyo midabbada.',
];
function settings(key, value) {
    const data = structuredClone(value);
    if (key === 'mudan.homepage') {
        assert.equal(data.title, 'The Dune Edit');
        assert.equal(data.so.title, 'Xulashada Ciidda Saxaraha');
        Object.assign(data, {title: home.title, eyebrow: home.eyebrow, lookDescription: home.shopTheLook.description});
        Object.assign(data.so, {title: 'Quruxda Asturnaanta', eyebrow: 'BARO MUDAN', actionLabel: 'Daawo dharka',
            lookDescription: 'Isku lammaani cabaayadda kareebka ah iyo garbasaarka dheer ee shiifoonka ah. Labaduba waa casaan madow. Mid walba gooni ayaad u iibsan kartaa.'});
    } else if (key === 'mudanSeo.metadata') {
        assert.equal(data.revision, 6);
        for (const [index, text] of descriptions.entries()) {
            data.overrides['collection:' + (2 + Math.floor(index / 2)) + (index % 2 ? ':so' : ':en')].description = text;
        }
        data.revision++;
    } else {
        assert.equal(data.revision, 10);
        assert.match(data.en.faq[0].answer, /university/);
        assert.match(data.so.faq[0].answer, /jaamacad/);
        data.en.faq[0].answer = 'MUDAN is a modest fashion store offering abayas, jackets and garbasaar in English and Somali. Orders here are simulated.';
        data.so.faq[0].answer = 'MUDAN waa dukaan dharka asturan oo iibiya cabaayado, jaakado iyo garbasaar. Dalabyadu waa tijaabo.';
        data.revision++;
    }
    return data;
}

async function plan(db) {
    const changes = [];
    const query = async (sql, args) => (await db.query(sql, args)).rows;
    function record(table, where, before, after) {
        if (!equal(before, after)) changes.push({table, where, before, after});
    }
    for (const [slug, en, next, so, translated] of names) {
        const translations = await query('SELECT id, "baseId", "languageCode", name, description, "customFieldsLocalalt" FROM product_translation WHERE slug=$1', [slug]);
        assert.equal(translations.length, 2);
        for (const {id, baseId, languageCode: lang, ...before} of translations) {
            const [old, name] = lang === 'en' ? [en, next] : [so, translated];
            assert.equal(before.name, old);
            const description = before.description.replace('the Hodan abaya','the classic crepe abaya')
                .replace('cabaayadda Hodan','cabaayadda kareebka ah');
            record('product_translation', {id}, before, {name, description,
                customFieldsLocalalt: before.customFieldsLocalalt?.replace(old, name) ?? null});
            if (lang === 'en') {
                const [row] = await query('SELECT "customFieldsImagealt" FROM product WHERE id=$1', [baseId]);
                record('product', {id:baseId}, row, {customFieldsImagealt: row.customFieldsImagealt.replace(old, name)});
            }
            const variants = await query('SELECT t.id,t.name FROM product_variant_translation t JOIN product_variant v ON v.id=t."baseId" WHERE v."productId"=$1 AND t."languageCode"=$2', [baseId,lang]);
            for (const v of variants) {
                assert.ok(v.name.startsWith(old));
                record('product_variant_translation', {id:v.id}, {name:v.name}, {name:v.name.replace(old,name)});
            }
            // Refresh only the denormalized text columns. Preserve stock, prices and all index keys.
            const rows = await query('SELECT "productVariantId","channelId","productName","productVariantName",description FROM search_index_item WHERE "productId"=$1 AND "languageCode"=$2', [baseId,lang]);
            assert.equal(rows.length, variants.length);
            for (const {productVariantId,channelId,...row} of rows) {
                assert.equal(row.productName, old);
                record('search_index_item', {productVariantId,channelId,languageCode:lang}, row,
                    {productName:name,productVariantName:row.productVariantName.replace(old,name),
                     description:row.description.replace('the Hodan abaya','the classic crepe abaya').replace('cabaayadda Hodan','cabaayadda kareebka ah')});
            }
        }
    }
    const entries = await query('SELECT id,key,value FROM settings_store_entry WHERE key=ANY($1)', [['mudan.homepage','mudanSeo.metadata','mudanAi.configuration']]);
    assert.equal(entries.length, 3);
    for (const {id,key,value} of entries) record('settings_store_entry',{id,key},{value},{value:settings(key,value)});
    return changes;
}
async function main(mode) {
    assert.ok(['plan','apply','rollback','check'].includes(mode));
    const db = await require('../fixture-db.cjs')();
    try {
        await db.query('ROLLBACK');
        await db.query("BEGIN ISOLATION LEVEL SERIALIZABLE; SET LOCAL lock_timeout='5s'; SET LOCAL search_path=public,pg_catalog");
        if (!fs.existsSync(journal)) {
            assert.equal(mode,'plan');
            assert.ok(fs.statSync('.local/private/phase09-1-recovery.dump').size > 0);
            fs.writeFileSync(journal, JSON.stringify(await plan(db)), {flag:'wx'});
        }
        const changes = JSON.parse(fs.readFileSync(journal, 'utf8'));
        const totals = {};
        let changed = 0;
        for (const {table, where, before, after} of changes) {
            assert.ok(['product','product_translation','product_variant_translation','search_index_item','settings_store_entry'].includes(table));
            const fields = Object.keys(before);
            const quote = k => {assert.match(k,/^[A-Za-z]+$/); return '"'+k+'"';};
            const condition = (keys, offset) => keys.map((k,i)=>quote(k)+'=$'+(offset+i+1));
            const filter = condition(Object.keys(where),0).join(' AND ');
            const result = await db.query('SELECT '+fields.map(quote)+' FROM '+table+' WHERE '+filter+' FOR UPDATE', Object.values(where));
            assert.equal(result.rowCount,1);
            const [from,to] = mode==='rollback' ? [after,before] : [before,after];
            totals[table]=(totals[table]||0)+1;
            if (equal(result.rows[0],to)) continue;
            assert.ok(equal(result.rows[0],from), 'Content changed since review in '+table);
            assert.notEqual(mode,'check');
            const update = condition(fields,Object.keys(where).length);
            const written=await db.query('UPDATE '+table+' SET '+update+' WHERE '+filter+' RETURNING '+fields.map(quote),
                [...Object.values(where),...fields.map(k=>to[k])]);
            assert.ok(equal(written.rows[0],to), 'Write mismatch in '+table);
            changed++;
        }
        await db.query(mode==='plan' ? 'ROLLBACK' : 'COMMIT');
        console.log(mode, totals, 'changed',changed);
    } finally { await db.end(); }
}
main(process.argv[2]).catch(e=>{console.error(e.message.slice(0,160)); process.exitCode=1;});
