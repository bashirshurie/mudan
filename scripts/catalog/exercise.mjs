// Local reversible acceptance checks. Run only against the imported demo.
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import assert from 'node:assert/strict';
import {session,login,list,readHome,setHome,root} from './api.mjs';
import {original,hodan} from './input.mjs';

const settings=parseEnv(readFileSync(root+'.local/phase02-access.env','utf8'));
const manager=await login(settings.MANAGER_EMAIL,settings.MANAGER_PASSWORD);
const editor=await login(settings.EDITOR_EMAIL,settings.EDITOR_PASSWORD);
// The original role-denial exercise needs the optional Phase 02 staff fixtures.
const published=await readHome(await login());
for (const api of [editor, manager]) {
    for(const q of ['{administrators{totalItems}}','{roles{totalItems}}','mutation{updateGlobalSettings(input:{}){__typename}}'])
        await assert.rejects(api(q),/not currently authorized/);
    if(api===editor) {
        await assert.rejects(api('{promotions{totalItems}}'),/not currently authorized/);
        assert.equal(await readHome(api),null);
        await assert.rejects(setHome(api,published));
    } else {
        assert.deepEqual(await readHome(api),published);
        const promos=await list(api,'promotions','couponCode enabled');
        assert.equal(promos.find(p=>p.couponCode==='MUDAN10')?.enabled,false);
    }
}
console.log('Role denials verified. Demo promotion disabled.');

const shop=session();
const promo=(await list(manager,'promotions','id name couponCode enabled actions{code args{name value}}')).find(p=>p.couponCode==='MUDAN10');
assert.ok(promo && !promo.enabled && promo.name==='MUDAN classroom 10%');
assert.equal(promo.actions[0].code,'order_percentage_discount');
assert.equal(promo.actions[0].args.find(arg=>arg.name==='discount').value,'10');
const setPromo=async(api,enabled)=>{
    const {updatePromotion:result}=await api(`mutation Toggle($input:UpdatePromotionInput!){
        updatePromotion(input:$input){...on Promotion{id enabled}}
    }`,{input:{id:promo.id,enabled}});
    assert.equal(result.enabled,enabled);
};
await assert.rejects(setPromo(editor,false),/not currently authorized/);
const getProduct=async slug=>(await shop('query Product($slug:String!){product(slug:$slug){id variants{id sku stockLevel priceWithTax}}}',{slug})).product;
const product=await getProduct(hodan);
const target=product.variants.find(v=>v.sku===original);
assert.ok(product.id==='1'&&target.id==='1'&&target.priceWithTax===6800);
const info='...on Order{state subTotalWithTax couponCodes lines{quantity productVariant{sku}}}';
const basket=session();
assert.equal((await basket('{activeOrder{id}}')).activeOrder,null);
try{
    await setPromo(manager,true);
    const {addItemToOrder:added}=await basket(`mutation Add{addItemToOrder(productVariantId:"1",quantity:1){${info}}}`);
    assert.equal(added.subTotalWithTax,6800);
    assert.equal(added.lines[0].productVariant.sku,original);
    const coupon=async couponCode=>(await basket(`mutation Apply($couponCode:String!){
        applyCouponCode(couponCode:$couponCode){__typename ${info}}
    }`,{couponCode})).applyCouponCode;
    const invalid=await coupon('MUDAN-NOT-VALID');
    assert.equal(invalid.__typename,'CouponCodeInvalidError');
    const discounted=await coupon('MUDAN10');
    assert.equal(discounted.subTotalWithTax,6120);
    assert.equal(discounted.state,'AddingItems');
    const {removeCouponCode:removed}=await basket('mutation Remove{removeCouponCode(couponCode:"MUDAN10"){subTotalWithTax couponCodes}}');
    assert.equal(removed.subTotalWithTax,6800);
    assert.deepEqual(removed.couponCodes,[]);
    console.log('Isolated merchandise subtotal in cents 6800 -> 6120 -> 6800. Invalid code rejected.');
}finally{
    await setPromo(manager,false);
    const {activeOrder}=await basket('{activeOrder{id}}');
    if(activeOrder) await basket('mutation Empty{removeAllOrderLines{__typename}}');
}
const current=await readHome(manager);
assert.ok(current.published && current.bannerVisible);
const publicPage=async()=>(await shop('{mudanHomepage{banner{title} featured{id} look{product{id}}}}')).mudanHomepage;
try {
    for (const target of ['//outside.invalid','https://outside.invalid','/search/../admin','/product/%2f']) {
        await assert.rejects(setHome(manager,{...current,target}));
    }
    await setHome(manager,{...current,bannerVisible:false,featuredIds:[...current.featuredIds].reverse()});
    const invisible=await publicPage();
    assert.equal(invisible.banner,null);
    assert.deepEqual(invisible.featured.map(x=>x.id),[...current.featuredIds].reverse());
    await setHome(manager,{...current,published:false});
    assert.equal(await publicPage(),null);
}finally{
    await setHome(manager,current);
}
console.log('Checked safe CTA validation, ordered products, banner visibility and publication.');
const alternate=product.variants.find(v=>v.sku!==original);
const {productVariant:before}=await editor('query V($id:ID!){productVariant(id:$id){stockLevels{stockOnHand stockAllocated}}}',{id:alternate.id});
const quantity=before.stockLevels[0].stockOnHand;
assert.ok(quantity>0 && before.stockLevels[0].stockAllocated===0);
const setStock=stockOnHand=>editor('mutation Stock($input:UpdateProductVariantInput!){updateProductVariant(input:$input){id}}',{input:{id:alternate.id,stockOnHand}});
try{
    await setStock(0);
    const sold=(await getProduct(hodan)).variants.find(v=>v.id===alternate.id);
    assert.equal(sold.stockLevel,'OUT_OF_STOCK');
    const isolated=session();
    try {
        const {addItemToOrder:rejected}=await isolated('mutation Try($id:ID!){addItemToOrder(productVariantId:$id,quantity:1){__typename}}',{id:sold.id});
        assert.equal(rejected.__typename,'InsufficientStockError');
    }finally{
        if((await isolated('{activeOrder{id}}')).activeOrder)await isolated('mutation Empty{removeAllOrderLines{__typename}}');
    }
}finally{await setStock(quantity);}
const setEnabled=enabled=>editor('mutation Toggle($input:UpdateProductInput!){updateProduct(input:$input){id enabled}}',{input:{id:product.id,enabled}});
try{
    await setEnabled(false);
    assert.equal(await getProduct(hodan),null);
    const page=await publicPage();
    assert.ok(!page.featured.some(p=>p.id===product.id) && !page.look.some(l=>l.product.id===product.id));
}finally{await setEnabled(true);}
assert.ok(await getProduct(hodan));
console.log('Zero stock prevented purchase. Disabled style left the Shop API, featured list and look. Original values restored.');

