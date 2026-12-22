import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {login,list,root} from './api.mjs';

const admin=await login();
const {activeChannel}=await admin('{activeChannel{id code defaultCurrencyCode}}');
assert.ok(activeChannel.id==='1'&&activeChannel.code==='__default_channel__'&&activeChannel.defaultCurrencyCode==='USD');
const file=root+'.local/phase02-access.env';
const roles=await list(admin,'roles','id code permissions channels{id}');
const users=await list(admin,'administrators','id emailAddress user{roles{id code}}');
const promotions=await list(admin,'promotions','id couponCode name');
const base=['ReadCatalog','CreateCatalog','UpdateCatalog','ReadTaxCategory','ReadTaxRate','ReadStockLocation','ReadTag'];
const profiles=[
    {title:'Catalog Editor',code:'catalog-editor',key:'EDITOR',permissions:base},
    {title:'Store Manager',code:'store-manager',key:'MANAGER',permissions:[...base,'ReadPromotion','CreatePromotion','UpdatePromotion','ManageHomepage']}
];
if(!existsSync(file)) {
    assert.ok(!profiles.some(p=>users.some(u=>u.emailAddress===p.code+'@mudan.invalid')||roles.some(r=>r.code===p.code)),'Existing access records require manual review');
    assert.ok(!promotions.some(p=>p.couponCode==='MUDAN10'),'Existing coupon conflict');
    writeFileSync(file,profiles.map(p=>p.key+'_EMAIL='+p.code+'@mudan.invalid\n'+p.key+'_PASSWORD='+randomBytes(24).toString('hex')).join('\n')+'\n',{flag:'wx'});
}
const settings=parseEnv(readFileSync(file,'utf8'));
for (const p of profiles) {
    const role=roles.find(r=>r.code===p.code) || (await admin(`mutation Role($input:CreateRoleInput!){
        createRole(input:$input){id channels{id} permissions}
    }`,{input:{code:p.code,description:p.title,channelIds:[activeChannel.id],permissions:p.permissions}})).createRole;
    assert.deepEqual(role.channels.map(c=>c.id),['1']);
    assert.ok(p.permissions.every(x=>role.permissions.includes(x))&&
        !role.permissions.some(x=>/Administrator|Role|Settings|System|SuperAdmin|ApiKey/.test(x)),'Review role permissions');
    const emailAddress=settings[p.key+'_EMAIL'];
    const user=users.find(u=>u.emailAddress===emailAddress);
    if(user) assert.deepEqual(user.user.roles.map(r=>r.id),[role.id]);
    else await admin('mutation User($input:CreateAdministratorInput!){createAdministrator(input:$input){id}}',{
        input:{firstName:'Demo',lastName:p.title,emailAddress,password:settings[p.key+'_PASSWORD'],roleIds:[role.id]}
    });
    console.log(p.title+' assigned only on the local channel');
}
const manager=await login(settings.MANAGER_EMAIL,settings.MANAGER_PASSWORD);
if(!promotions.some(p=>p.couponCode==='MUDAN10')){
    const {createPromotion:promo}=await manager(`mutation Demo($input:CreatePromotionInput!){
        createPromotion(input:$input){__typename ...on Promotion{id enabled}}
    }`,{input:{enabled:false,couponCode:'MUDAN10',conditions:[],translations:[{languageCode:'en',name:'MUDAN classroom 10%',description:'Demo merchandise discount'}],
        actions:[{code:'order_percentage_discount',arguments:[{name:'discount',value:'10'}]}]}});
    assert.equal(promo.enabled,false);
    console.log('Created disabled classroom promotion');
}

