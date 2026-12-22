import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

export const directory = fileURLToPath(new URL('../../catalog/',import.meta.url));
export const original = 'MUDAN-HODAN-MER-M';
export const hodan = 'hodan-crepe-abaya';
export const code = name => name.toLowerCase().replaceAll(' ', '-');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const expected = json(new URL('./inputs.sha256.json', import.meta.url));
function unique(items, count, label) {
    assert.ok(Array.isArray(items) && items.length === count && new Set(items).size === count, 'Invalid or duplicate '+label);
}
function text(...items) {
    for (const x of items) assert.ok(typeof x === 'string' && x.trim() && x.length <= 250, 'Invalid catalog text');
}
export function validate(c, home) {
    assert.ok(c.schemaVersion === 1 && home.schemaVersion === 1 && c.brand === 'MUDAN' &&
        c.languageCode === 'en' && c.currencyCode === 'USD', 'Wrong schema, store, language or currency');
    assert.deepEqual(c.collections.map(x=>x.slug).sort(), ['abayas','garbasaar','jackets']);
    for(const group of c.collections) {
        text(group.name);
        assert.equal(c.products.filter(p=>p.collection===group.slug).length,4);
    }
    unique(c.colors.map(x=>x.name),11,'colors');
    for(const color of c.colors) assert.match(color.hex,/^#[\da-f]{6}$/i);
    const slugs=c.products.map(x=>x.slug);
    unique(slugs,12,'slugs');
    const variants=c.products.flatMap(x=>x.variants);
    unique(variants.map(x=>x.sku),156,'SKUs');
    for(const [index,p] of c.products.entries()) {
        assert.match(p.slug,/^[a-z0-9-]+$/);
        text(p.name,p.fabric,p.care,p.featuredAsset.alt);
        assert.ok(p.description.trim());
        assert.equal(p.displayOrder,index+1);
        assert.equal(p.featuredAsset.path,'images/'+p.slug+'.webp');
        assert.ok(p.options.Color.includes(p.featuredAsset.shownColor));
        unique(p.options.Color,3,'colors');
        assert.ok(p.options.Color.every(name=>c.colors.some(x=>x.name===name)));
        if (p.collection==='garbasaar') {
            assert.deepEqual(p.options.Size,['One size']);
            text(p.dimensions);
        } else assert.deepEqual(p.options.Size,['XS','S','M','L','XL','XXL']);
        unique(p.variants.map(v=>v.color+'/'+v.size), 3*p.options.Size.length,'option combinations');
        for(const v of p.variants) {
            assert.match(v.sku,/^MUDAN-[A-Z0-9-]+$/);
            assert.ok(p.options.Color.includes(v.color)&&p.options.Size.includes(v.size),'Invalid option assignment');
            assert.ok(Number.isSafeInteger(v.priceInCents)&&v.priceInCents>0&&v.priceInCents<2147483648,'Invalid price');
            assert.ok(Number.isSafeInteger(v.initialStock)&&v.initialStock>=0,'Invalid stock');
        }
    }
    const old=c.products.find(p=>p.slug===hodan).variants.find(v=>v.sku===original);
    assert.ok(old?.priceInCents===6800 && old.color==='Merlot' && old.size==='M','Invalid original variant');
    assert.ok(typeof home.enabled==='boolean' && home.action.target==='all-products');
    text(home.title,home.eyebrow,home.tagline,home.action.label,home.alt,home.featuredHeading,home.shopTheLook.label,home.shopTheLook.description);
    unique(home.featuredProductSlugs,12,'featured products');
    assert.ok(home.featuredProductSlugs.every(s=>slugs.includes(s)));
    for (const item of home.shopTheLook.products) assert.ok(c.products.find(p=>p.slug===item.slug)?.options.Color.includes(item.color),'Invalid look item');
    const images=[...c.products.map(x=>x.featuredAsset.path),home.desktopImage,home.mobileImage];
    unique(images,14,'asset references');
    assert.ok(images.every(x=>Object.hasOwn(expected,x)&&x.endsWith('.webp')),'Missing image');
    return images;
}

export async function inputs() {
    const paths=readdirSync(directory,{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(f=>f!=='images');
    assert.deepEqual(paths.sort(),Object.keys(expected).sort(),'Unexpected input files');
    for (const file of paths) {
        const data=readFileSync(directory+file);
        assert.equal(createHash('sha256').update(data).digest('hex'),expected[file],'Input checksum failed for '+file);
        if(file.endsWith('.webp')) {
            const image=sharp(data,{failOn:'warning'});
            assert.equal((await image.metadata()).format,'webp');
            await image.resize(2).toBuffer();
        }
    }
    const catalog=json(directory+'catalog.json'), home=json(directory+'homepage.json');
    return {catalog,home,images:validate(catalog,home)};
}

