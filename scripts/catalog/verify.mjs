import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import assert from 'node:assert/strict';
import {session,login,list,readHome,setHome,root} from './api.mjs';
import {inputs,hodan,original} from './input.mjs';

const {catalog,home}=await inputs();
const shop=session(),admin=await login();
const products=await list(admin,'products','id slug enabled featuredAsset{id name} customFields{fabric care dimensions imageAlt shownColor}');
const variants=await list(admin,'productVariants','id sku enabled product{id} priceWithTax currencyCode trackInventory stockLevels{stockOnHand stockAllocated} options{name} facetValues{name}');
const assets=await list(admin,'assets','id name preview tags{value}');
const seedAssets=assets.filter(a=>a.tags.some(t=>t.value.startsWith('mudan-phase02-')));
assert.equal(seedAssets.length,14);
for(const a of seedAssets) {
    assert.equal(new URL(a.preview).origin,'http://127.0.0.1:3000');
    const response=await fetch(a.preview,{redirect:'error'});
    assert.ok(response.ok && response.headers.get('content-type').startsWith('image/') && (await response.arrayBuffer()).byteLength>500,'Broken preview');
}
const index=new Set();
for(const collection of catalog.collections) {
    const {search,collection:record}=await shop(`query Check($slug:String!){
        collection(slug:$slug){slug}
        search(input:{collectionSlug:$slug,groupByProduct:false,take:100}){totalItems items{sku slug currencyCode}}
    }`,{slug:collection.slug});
    assert.equal(record.slug,collection.slug);
    const styles=catalog.products.filter(p=>p.collection===collection.slug);
    const items=search.items.filter(x=>styles.some(p=>p.slug===x.slug));
    assert.equal(new Set(items.map(i=>i.slug)).size,4);
    assert.deepEqual(items.map(i=>i.sku).sort(),styles.flatMap(p=>p.variants.map(v=>v.sku)).sort());
    items.forEach(i=>index.add(i.sku));
}
assert.equal(index.size,156);
for(const p of catalog.products) {
    const hits=products.filter(x=>x.slug===p.slug);
    assert.equal(hits.length,1);
    const [product]=hits;
    assert.ok(product.enabled);
    if(p.slug===hodan) assert.equal(product.id,'1');
    assert.equal(product.featuredAsset.name,p.featuredAsset.path.split('/')[1]);
    for(const k of ['fabric','care','dimensions']) assert.equal(product.customFields[k],p[k]);
    assert.equal(product.customFields.imageAlt,p.featuredAsset.alt);
    assert.equal(product.customFields.shownColor,p.featuredAsset.shownColor);
    const {product:detail}=await shop(`query CheckProduct($slug:String!){
        product(slug:$slug){id featuredAsset{id} collections{slug} optionGroups{name options{name customFields{swatch}}}
            variants{id sku currencyCode priceWithTax stockLevel options{name}}}
    }`,{slug:p.slug});
    assert.equal(detail.id,product.id);
    assert.equal(detail.featuredAsset.id,product.featuredAsset.id);
    assert.ok(detail.collections.some(c=>c.slug===p.collection));
    assert.equal(detail.variants.length,p.variants.length);
    for (const [key,names] of Object.entries(p.options)){
        const group=detail.optionGroups.find(g=>g.name===key);
        assert.deepEqual(group.options.map(o=>o.name).sort(),[...names].sort());
        if(key==='Color') for(const option of group.options) assert.equal(option.customFields.swatch,catalog.colors.find(c=>c.name===option.name).hex);
    }
    for (const v of p.variants) {
        const rows=variants.filter(x=>x.sku===v.sku);
        assert.equal(rows.length,1,v.sku);
        const [row]=rows;
        const live=detail.variants.find(x=>x.sku===v.sku);
        assert.ok(row.enabled && row.product.id===product.id && live.id===row.id);
        if(v.sku===original) assert.equal(row.id,'1');
        assert.equal(row.trackInventory,v.sku===original?'INHERIT':'TRUE');
        assert.equal(row.stockLevels[0].stockOnHand,v.sku===original?12:v.initialStock);
        assert.equal(row.stockLevels[0].stockAllocated,0);
        assert.notEqual(live.stockLevel,'OUT_OF_STOCK');
        assert.equal(live.currencyCode,'USD');
        assert.equal(live.priceWithTax,v.priceInCents);
        assert.deepEqual(live.options.map(o=>o.name).sort(),[v.size,v.color].sort());
        assert.deepEqual(row.facetValues.map(o=>o.name).sort(),[v.size,v.color].sort());
    }
}
const {mudanHomepage:page}=await shop('{mudanHomepage{banner{title desktop{name} mobile{name} target} featured{slug} look{color product{slug}}}}');
assert.equal(page.banner.title,home.title);
assert.equal(page.banner.target,'/search');
assert.equal('images/'+page.banner.desktop.name,home.desktopImage);
assert.equal('images/'+page.banner.mobile.name,home.mobileImage);
assert.deepEqual(page.featured.map(p=>p.slug),home.featuredProductSlugs);
assert.deepEqual(page.look.map(x=>({slug:x.product.slug,color:x.color})),home.shopTheLook.products);
const color=(await list(admin,'facets','code values{id code}')).find(f=>f.code==='mudan-color').values.find(c=>c.code==='merlot');
const result=await shop(`query Filter($id:ID!){search(input:{term:"Hodan",collectionSlug:"abayas",facetValueFilters:[{and:$id}],groupByProduct:false}){items{sku}}}`,{id:color.id});
assert.equal(result.search.items.length,6);
assert.ok(result.search.items.every(x=>x.sku.includes('-MER-')));
console.log('Verified 12 slugs, 156 indexed SKUs, prices, stock, options, swatches, 14 previews, 3 filtered collections, Merlot search and published links.');
const access=parseEnv(readFileSync(root+'.local/phase02-access.env','utf8'));
const settings=await readHome(admin);
const {failed,completed}=await admin(`{
    failed:jobs(options:{take:1,filter:{state:{eq:"FAILED"},queueName:{eq:"update-search-index"}}}){totalItems}
    completed:jobs(options:{take:1,filter:{state:{eq:"COMPLETED"},queueName:{eq:"update-search-index"}}}){totalItems}
}`);
assert.equal(failed.totalItems,0);
assert.ok(completed.totalItems>0);
console.log('Completed search jobs',completed.totalItems,'failed',failed.totalItems);
for (const key of ['EDITOR','MANAGER']) {
    const api=await login(access[key+'_EMAIL'],access[key+'_PASSWORD']);
    for(const q of ['{administrators{totalItems}}','{roles{totalItems}}','mutation{updateGlobalSettings(input:{}){__typename}}'])
        await assert.rejects(api(q),/not currently authorized/);
    if(key==='EDITOR') {
        await assert.rejects(api('{promotions{totalItems}}'),/not currently authorized/);
        assert.equal(await readHome(api),null);
        await assert.rejects(setHome(api,settings));
    } else {
        assert.deepEqual(await readHome(api),settings);
        const promos=await list(api,'promotions','couponCode enabled');
        assert.equal(promos.find(p=>p.couponCode==='MUDAN10')?.enabled,false);
    }
}
console.log('Role denials verified. Demo promotion disabled.');

