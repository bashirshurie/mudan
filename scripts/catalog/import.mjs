import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync, renameSync, mkdirSync} from 'node:fs';
import {inputs,directory,original,hodan,code} from './input.mjs';
import {list,login,readHome,setHome,root} from './api.mjs';

const apply = process.argv[2] === '--apply';
assert.ok(process.argv.length===3 && ['--apply','--dry-run'].includes(process.argv[2]), 'Choose --dry-run or --apply');
const {catalog,home,images}=await inputs();
const api=await login();
const {activeChannel:channel,taxRates,stockLocations,globalSettings}=await api(`{
    activeChannel{id code defaultCurrencyCode availableLanguageCodes pricesIncludeTax defaultTaxZone{id}}
    taxRates{items{value category{id} zone{id}}} stockLocations{items{id}} globalSettings{trackInventory}
}`);
assert.ok(channel.id==='1' && channel.code==='__default_channel__' && channel.defaultCurrencyCode==='USD' &&
    channel.availableLanguageCodes.includes('en') && !channel.pricesIncludeTax && globalSettings.trackInventory &&
    stockLocations.items.length===1 && stockLocations.items[0].id==='1', 'Channel or stock configuration conflict');
const rates=taxRates.items.filter(x=>x.zone.id===channel.defaultTaxZone.id && x.category.id==='1');
assert.ok(rates.length===1 && rates[0].value===0, 'Expected the original zero tax rate');
const statePath=root+'.local/mudan-import.json';
const state=existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):{};
function checkpoint(key,value) {
    state[key]=value;
    writeFileSync(statePath+'.tmp',JSON.stringify(state,null,2)+'\n');
    renameSync(statePath+'.tmp',statePath);
}
const products=await list(api,'products','id slug name enabled channels{id} assets{id} featuredAsset{id} facetValues{id} optionGroups{id code} customFields{fabric care dimensions imageAlt shownColor}');
const variants=await list(api,'productVariants','id sku product{id} channels{id} options{id code name groupId} facetValues{id} priceWithTax');
const groups=await list(api,'productOptionGroups','id name code options{id name code customFields{swatch}}');
const collections=await list(api,'collections','id slug name filters{code args{name value}}');
const facets=await list(api,'facets','id code values{id code name}');
const assets=await list(api,'assets','id name source tags{value}');
const existingHome=await readHome(api);
const by=(rows,key,value)=>{
    const found=rows.filter(row=>row[key]===value);
    assert.ok(found.length<=1,'Ambiguous '+key+' '+value);
    return found[0];
};
const old=by(variants,'sku',original);
if(!state.hodanDetails){
    assert.equal(old?.priceWithTax,6800,'The original Hodan price has changed. Review before importing.');
    assert.ok(by(products,'slug',hodan)?.optionGroups.map(g=>g.code).sort().join(',')==='color,size',
        'Unexpected original option groups');
}
assert.ok(old?.id==='1' && old.product.id==='1' && by(products,'slug',hodan)?.id==='1','Original Hodan identity changed');
const facetSpec = {
    category:catalog.collections.map(x=>x.name),
    color:catalog.colors.map(x=>x.name),
    size:[...new Set(catalog.products.flatMap(p=>p.options.Size))],
};
const groupCode=(p,k)=> (p.slug===hodan?'':p.slug+'-')+code(k);
const tag=path=>'mudan-phase02-'+path.split('/')[1].split('.')[0];
const assetByPath=new Map();
const own = (key,row,allowed=false) => {
    if(state[key]) assert.equal(row?.id,state[key],'Imported identity changed for '+key);
    else if(row) assert.ok(allowed || state.pending===key, 'Existing record conflicts with '+key);
};
for(const path of images){
    const matches=assets.filter(a=>a.tags.some(t=>t.value===tag(path)) || a.name===path.split('/')[1]);
    assert.ok(matches.length<=1,'Ambiguous image '+path);
    const asset=matches[0];
    own(path,asset,asset?.tags.some(t=>t.value===tag(path)));
    if(asset) {
        assert.equal(new URL(asset.source).origin,'http://127.0.0.1:3000');
        const response=await fetch(asset.source,{redirect:'error'});
        const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
        assert.ok(response.ok && hash(Buffer.from(await response.arrayBuffer()))===hash(readFileSync(directory+path)), 'Image content conflict '+path);
        assetByPath.set(path,asset);
    }
}
for(const [key,values] of Object.entries(facetSpec)) {
    const facet=by(facets,'code','mudan-'+key);
    own('facet:'+key,facet);
    if(facet) for(const name of values) assert.ok(by(facet.values,'code',code(name)), 'Missing imported filter value '+name);
}
for (const group of catalog.collections) own('collection:'+group.slug,by(collections,'slug',group.slug));
let missing=0,styles=0;
for(const p of catalog.products) {
    const product=by(products,'slug',p.slug);
    own(p.slug,product,p.slug===hodan);
    if(product) {
        assert.deepEqual(product.channels.map(x=>x.id),['1'],'Unexpected product channels');
        if(p.slug===hodan && !state.hodanDetails) {
            assert.equal(product.name,p.name);
            assert.ok(product.assets.every(a=>a.id===assetByPath.get(p.featuredAsset.path)?.id),'Existing Hodan media conflict');
        }
    } else styles++;
    if(product && !state[p.slug+':done']) {
        assert.ok(product.optionGroups.every(g=>Object.keys(p.options).some(k=>groupCode(p,k)===g.code)),
            'Unrecognized option group on '+p.slug);
    }
    const choices={};
    for(const [key,values] of Object.entries(p.options)) {
        const group=by(groups,'code',groupCode(p,key));
        const linked=product?.optionGroups.find(g=>g.code===groupCode(p,key));
        if(linked)assert.equal(linked.id,group?.id,'Option group identity conflict');
        own('group:'+groupCode(p,key),group,p.slug===hodan && group?.id===(key==='Color'?'1':'2'));
        if(group){
            assert.ok(!products.some(x=>x.id!==product?.id && x.optionGroups.some(g=>g.id===group.id)),'Shared option group conflict');
            if(!state[p.slug+':done'])assert.equal(group.name,key);
            for(const name of values) {
                const option=by(group.options,'code',code(name));
                if(option) {
                    if(!state[p.slug+':done']) assert.equal(option.name,name,'Option code clash');
                    choices[name]=option.id;
                }
            }
        }
    }
    for(const v of p.variants) {
        const existing=by(variants,'sku',v.sku);
        if(!existing){
            assert.ok(!state[p.slug+':done'],'Manager removed or renamed '+v.sku);
            assert.ok(!variants.some(x=>x.product.id===product?.id && [choices[v.color],choices[v.size]].every(id=>x.options.some(o=>o.id===id))),'Different SKU for requested option combination');
            missing++;
        }else {
            assert.equal(existing.product.id,product?.id,'Product conflict for '+v.sku);
            assert.deepEqual(existing.channels.map(x=>x.id),['1']);
            assert.deepEqual(existing.options.map(o=>o.id).sort(),[choices[v.color],choices[v.size]].sort(),'Option conflict for '+v.sku);
        }
    }
}
console.log((apply?'Apply':'Dry run')+' validated 12 styles and 156 SKUs on the local USD channel.');
console.log('Missing products',styles,'variants',missing,'assets',images.length-assetByPath.size,'collections',catalog.collections.filter(c=>!by(collections,'slug',c.slug)).length);
if(!apply || state.complete) {
    if(state.complete) console.log('Import already complete. No catalog or homepage writes.');
    process.exit(0);
}
mkdirSync(root+'.local',{recursive:true});
const tr=(name,more={})=>[{languageCode:'en',name,...more}];
async function create(entity,input,fields='id'){
    const op='create'+entity;
    return (await api(`mutation Create($input:Create${entity}Input!){${op}(input:$input){${fields}}}`,{input}))[op];
}
async function remember(key,found,insert) {
    if(!found)checkpoint('pending',key);
    const row=found||await insert();
    assert.ok(row?.id,'Creation failed for '+key);
    checkpoint(key,row.id);
    if(state.pending===key) checkpoint('pending',null);
    return row;
}
for(const path of images) {
    const asset=await remember(path,assetByPath.get(path),async()=>{
        const {createAssets}=await api(`mutation Upload($input:[CreateAssetInput!]!){
            createAssets(input:$input){...on Asset{id} ...on ErrorResult{message}}
        }`,{input:[{file:null,tags:[tag(path)]}]},directory+path);
        return createAssets[0];
    });
    assetByPath.set(path,asset);
}
const optionInput=name=>({code:code(name),translations:tr(name)});
const filterIds={};
for(const [key,names] of Object.entries(facetSpec)) {
    const facetCode='mudan-'+key;
    const facet=await remember('facet:'+key,by(facets,'code',facetCode),()=>create('Facet',{
        code:facetCode,isPrivate:false,translations:tr(key[0].toUpperCase()+key.slice(1)),values:names.map(optionInput)
    },'id values{id code}'));
    filterIds[key]=Object.fromEntries(facet.values.map(x=>[x.code,x.id]));
}
for(const group of catalog.collections) {
    await remember('collection:'+group.slug,by(collections,'slug',group.slug),()=>create('Collection',{
        isPrivate:false,inheritFilters:false,translations:tr(group.name,{slug:group.slug,description:''}),
        filters:[{code:'facet-value-filter',arguments:[
            {name:'facetValueIds',value:JSON.stringify([filterIds.category[group.slug]])},
            {name:'containsAny',value:'false'},{name:'combineWithAnd',value:'true'}
        ]}]
    }));
}
for(const p of catalog.products) {
    if(state[p.slug+':done']) continue;
    const image=assetByPath.get(p.featuredAsset.path).id;
    const customFields={fabric:p.fabric,care:p.care,dimensions:p.dimensions,imageAlt:p.featuredAsset.alt,shownColor:p.featuredAsset.shownColor};
    const media={featuredAssetId:image,assetIds:[image],facetValueIds:[filterIds.category[p.collection]]};
    const product=await remember(p.slug,by(products,'slug',p.slug),()=>create('Product',{
        enabled:true,...media,customFields,translations:tr(p.name,{description:p.description,slug:p.slug})
    },'id optionGroups{id}'));
    if(p.slug===hodan && !state.hodanDetails) {
        const input={id:product.id,customFields:Object.fromEntries(Object.entries(customFields).filter(([key])=>product.customFields[key]==null))};
        if(!product.assets.length) Object.assign(input,{featuredAssetId:image,assetIds:[image]});
        input.facetValueIds=[...new Set([...product.facetValues.map(x=>x.id),...media.facetValueIds])];
        await api('mutation Patch($input:UpdateProductInput!){updateProduct(input:$input){id}}',{input});
        checkpoint('hodanDetails',true);
    }
    const options={};
    for(const [key,names] of Object.entries(p.options)) {
        const groupKey=groupCode(p,key);
        const group=await remember('group:'+groupKey,by(groups,'code',groupKey),()=>create('ProductOptionGroup',{
            code:groupKey,translations:tr(key),options:[]
        },'id options{id code}'));
        for (const name of names) {
            const swatch=key==='Color'?catalog.colors.find(x=>x.name===name).hex:null;
            let option=by(group.options,'code',code(name));
            if(!option) option=await create('ProductOption',{...optionInput(name),productOptionGroupId:group.id,customFields:{swatch}});
            else if(swatch && option.customFields?.swatch==null) await api('mutation Color($input:UpdateProductOptionInput!){updateProductOption(input:$input){id}}',{input:{id:option.id,customFields:{swatch}}});
            options[name]=option.id;
        }
        if(!product.optionGroups.some(x=>x.id===group.id)) await api('mutation Link($p:ID!,$g:ID!){addOptionGroupToProduct(productId:$p,optionGroupId:$g){id}}',{p:product.id,g:group.id});
    }
    const rows=[];
    for(const v of p.variants){
        const facetValueIds=[filterIds.color[code(v.color)],filterIds.size[code(v.size)]];
        const existing=by(variants,'sku',v.sku);
        if(!existing)rows.push({
            productId:product.id,sku:v.sku,enabled:true,price:v.priceInCents,taxCategoryId:'1',trackInventory:'TRUE',
            stockOnHand:v.initialStock,optionIds:[options[v.color],options[v.size]],facetValueIds,
            translations:tr([p.name,v.color,v.size].join(' '))
        });
        else if(v.sku===original && !state.originalFacets) {
            await api('mutation Original($input:UpdateProductVariantInput!){updateProductVariant(input:$input){id}}',
                {input:{id:existing.id,facetValueIds:[...new Set([...existing.facetValues.map(f=>f.id),...facetValueIds])]}});
            checkpoint('originalFacets',true);
        }
    }
    if(rows.length) {
        const {createProductVariants:created}=await api('mutation Variants($input:[CreateProductVariantInput!]!){createProductVariants(input:$input){id sku}}',{input:rows});
        assert.deepEqual(created.map(v=>v.sku).sort(),rows.map(v=>v.sku).sort());
    }
    checkpoint(p.slug+':done',true);
}
if(!existingHome && !state.homepage) {
    await setHome(api,{
        published:true,bannerVisible:home.enabled,eyebrow:home.eyebrow,title:home.title,tagline:home.tagline,
        desktopId:state[home.desktopImage],mobileId:state[home.mobileImage],alt:home.alt,
        target:'/search',actionLabel:home.action.label,featuredHeading:home.featuredHeading,
        featuredIds:home.featuredProductSlugs.map(slug=>state[slug]),
        lookLabel:home.shopTheLook.label,lookDescription:home.shopTheLook.description,
        look:home.shopTheLook.products.map(x=>({productId:state[x.slug],color:x.color})),
    });
}
checkpoint('homepage',true);
checkpoint('complete',true);
console.log('Import complete. Existing prices, allocations and stock retained.');

