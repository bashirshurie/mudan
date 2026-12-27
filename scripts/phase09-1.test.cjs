const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('node:module').createRequire(path.resolve(__dirname,'../apps/server/package.json'));
process.env.TS_NODE_PROJECT = load.resolve('./tsconfig.json');
load('ts-node/register/transpile-only');
const feature = file => load('./src/plugins/' + file + '.ts');
const {pageQuery,catalogInput} = feature('ai-search/page');
const {defaults,interpret,policy,messageLanguage,faqKey} = feature('ai-search/intent');
const {AiShop} = feature('ai-search/ai-search.plugin');
const {ShoppingCatalog,NarrowRequest} = feature('ai-search/catalog');
const {PrivateRegistration,PrivateRegistrationPlugin,PrivateCustomerStrategy,privateSettings,isPrivateSession,validPhone} = feature('demo/registration.plugin');
const map = require('./catalog/phase09-names.json');

test('each locale has 12 distinct titles and retains the original stable product URL', () => {
    for(const column of [0,2,4]) assert.equal(new Set(map.map(row => row[column])).size,12);
    for (const [slug,old,title,,so] of map) {
        assert.ok(!title.includes(old.split(' ')[0]) && !so.includes(old.split(' ')[0]));
        assert.equal(require('../catalog/catalog.json').products.find(p=>p.slug===slug).name,title);
    }
    assert.equal(require('../catalog/homepage.json').title,'The Art of Modesty');
});
test('messages use their own language and ambiguous phrases retain the storefront language', () => {
    for(const q of ['What is MUDAN?','Do you deliver in Mogadishu?','Show me black abayas under $70.','Compare two jackets.'])
        assert.equal(messageLanguage(q,'so'),'en');
    for(const q of ['Waa maxay MUDAN?','Ma keentaan Muqdisho?','Waxaan rabaa cabaayad madow oo ka yar $70.','Isbarbar dhig laba jaakadood.'])
        assert.equal(messageLanguage(q,'en'),'so');
    for (const l of ['en','so']) assert.equal(messageLanguage('MUDAN',l),l);
    assert.equal(policy('Ma keentaan Muqdisho?'),'delivery');
    assert.equal(faqKey('Tell me about MUDAN!'),faqKey('What is MUDAN?'));
    assert.deepEqual(interpret('Show me black abayas under $70.').filters,interpret('Waxaan rabaa cabaayad madow oo ka yar $70.').filters);
});
test('FAQ and local comparisons do not need a provider or opt-in', async () => {
    const shop = new AiShop({config:async()=>defaults,record:async()=>{},refine:async()=>assert.fail()}, {
        find:async()=>[], reply: (ctx,i) => ({answer:ctx.languageCode+' '+i.cue}),
    });
    for (const [lang,q,expected] of [['so','What is MUDAN?',defaults.en.faq[0].answer],['en','Waa maxay MUDAN?',defaults.so.faq[0].answer],
        ['en','Isbarbar dhig laba jaakadood.','so compare'],['so','Compare two jackets.','en compare']]) {
        const r=await shop.askShop({languageCode:lang},{text:q,kind:'chat',external:false});
        assert.equal(r.answer,expected);
    }
});
test('too many eligible AI candidates ask for a narrower query without a partial ranking', async () => {
    const catalog=new ShoppingCatalog({getRepository:()=>({query:async()=>Array(257).fill({})})});
    await assert.rejects(catalog.find({currencyCode:'USD',languageCode:'en'},interpret('jackets')),NarrowRequest);
    const shop=new AiShop({config:async()=>defaults,record:async()=>{}},catalog);
    const r=await shop.askShop({currencyCode:'USD',languageCode:'en'},{kind:'chat',text:'jackets',external:false});
    assert.match(r.answer,/many options/);
    assert.equal(r.cards,undefined);
});
test('ASCII digits only with no coercion, trimming or national minimum', () => {
    for(const x of [null,undefined,'','0','0001','0612345678','1'.repeat(40)]) assert.equal(validPhone(x),true);
    for(const x of [123,' 123','123 ','01\n','+252','١٢','1.2','123-456','123x','1'.repeat(41)]) assert.equal(validPhone(x),false);
});
const local = {APP_ENV:'local',MUDAN_SITE_MODE:'local',MUDAN_PRIVATE_DEMO_REGISTRATION:'true',MUDAN_LOCAL_LAUNCH:'server',DB_CLUSTER_ID:'123'};
const visitor = {apiType:'shop',channel:{code:'__default_channel__'}};
const details = {firstName:'Test',lastName:'Fixture',emailAddress:'shop@example.invalid',password:'synthetic-only'};

test('private registration rejects invalid identities, privilege claims and ineligible contexts', async () => {
    const resolver=new PrivateRegistration({getRepository:()=>assert.fail()});
    assert.equal(resolver.privateCustomerRegistration(visitor),false);
    PrivateRegistrationPlugin.init(privateSettings(local));
    try {
        assert.equal(resolver.privateCustomerRegistration({...visitor,session:{activeOrderId:1}}),true);
        for(const extra of [{activeUserId:1},{apiType:'admin'},{session:{apiType:'admin'}},{channel:{code:'foreign'}}]) {
            assert.equal(resolver.privateCustomerRegistration({...visitor,...extra}),false);
            await assert.rejects(resolver.createDemoCustomer({...visitor,...extra},details),/forbidden/i);
        }
        for(const extra of [{emailAddress:'bad'},{roles:['admin']},{id:1},{phoneNumber:'bad'},{password:''},
            {firstName:' '},{lastName:''},{verified:true},{emailAddress:undefined}])
            await assert.rejects(resolver.createDemoCustomer(visitor,{...details,...extra}),/Invalid registration/);
    } finally {PrivateRegistrationPlugin.init({enabled:false});}
});
test('a fresh demo customer uses normalized supplied email and stays unverified', async () => {
    const user={id:1,verified:false,authenticationMethods:[]};
    const repo={query:async()=>[],save:async row=>Object.assign(row,{id:2})};
    const resolver=new PrivateRegistration({getRepository:()=>repo},{
        createCustomerUser:async(ctx,identifier,password)=>{
            assert.equal(identifier,details.emailAddress);
            assert.equal(password,details.password);
            return user;
        },
    },{assignToCurrentChannel:async customer=>assert.equal(customer.emailAddress,details.emailAddress)},
    {createHistoryEntryForCustomer:async e=>assert.equal(e.type,'CUSTOMER_REGISTERED')});
    PrivateRegistrationPlugin.init(privateSettings(local));
    try {
        assert.equal(await resolver.createDemoCustomer(visitor,{...details,emailAddress:' Shop@Example.invalid '}),true);
        assert.equal(user.verified,false);
        assert.equal(user.authenticationMethods[0].strategy,'privateCustomer');
    } finally {PrivateRegistrationPlugin.init({enabled:false});}
});
test('private policy requires every explicit setting and fails closed on invalid values',()=>{
    assert.equal(privateSettings({}).enabled,false);
    for(const key of Object.keys(local)) for (const value of [undefined,'','production','TRUE','invalid'])
        assert.equal(privateSettings({...local,[key]:value}).enabled,false);
    assert.equal(privateSettings({...local,MUDAN_PRIVATE_PENDING_CUSTOMER:'*'}).enabled,false);
    const reviewed = '1:2:3:1700000000000,5:6:7:1800000000000';
    assert.equal(privateSettings({...local,MUDAN_PRIVATE_PENDING_CUSTOMER:reviewed}).existing,reviewed);
    for (const entry of [reviewed+',',','+reviewed,reviewed+',*',reviewed+',5:6:7:invalid']) {
        assert.equal(privateSettings({...local,MUDAN_PRIVATE_PENDING_CUSTOMER:entry}).enabled,false);
    }
    assert.equal(privateSettings(local).enabled,true);
});
test('session access requires the private shop strategy and the enabled local policy',()=>{
    const ctx={...visitor,activeUserId:2,session:{apiType:'shop',authenticationStrategy:'privateCustomer'}};
    assert.equal(isPrivateSession(ctx),false);
    PrivateRegistrationPlugin.init(privateSettings(local));
    try {
        assert.equal(isPrivateSession(ctx),true);
        for(const extra of [{session:{apiType:'shop',authenticationStrategy:'native'}},{apiType:'admin'},
            {channel:{code:'other'}},{activeUserId:null}]) assert.equal(isPrivateSession({...ctx,...extra}),false);
    } finally {PrivateRegistrationPlugin.init({enabled:false});}
});
test('email conflicts never trigger customer creation or password verification',async()=>{
    const resolver=new PrivateRegistration({getRepository:()=>({query:async()=>[{exists:true}]})},{createCustomerUser:()=>assert.fail()});
    PrivateRegistrationPlugin.init(privateSettings(local));
    try {assert.equal(await resolver.createDemoCustomer(visitor,details),false);}
    finally {PrivateRegistrationPlugin.init({enabled:false});}
});
test('only the Shop API can attempt a private password check and failed proof grants nothing',async()=>{
    let attempts=0;
    const login=new PrivateCustomerStrategy({authenticate:async()=>{attempts++;return false;}});
    assert.equal(await login.authenticate(visitor,{}),false);
    PrivateRegistrationPlugin.init(privateSettings(local));
    try {
        assert.equal(await login.authenticate({...visitor,apiType:'admin'},{}),false);
        assert.equal(await login.authenticate({...visitor,activeUserId:1},{}),false);
        assert.equal(attempts,0);
        assert.equal(await login.authenticate(visitor,{}),false);
        assert.equal(attempts,1);
    } finally {PrivateRegistrationPlugin.init({enabled:false});}
});
test('untrusted query parameters cannot change SQL order or exceed the page bound',()=>{
    for(const input of [{take:25},{page:0},{sort:'random()'},{facets:[['1 OR true']]},{text:'x'.repeat(241)}])
        assert.equal(catalogInput.safeParse(input).success,false);
    const q=pageQuery('1','en','USD',catalogInput.parse({text:"x' or true"}),[]);
    assert.ok(!q.sql.includes("x' or true"));
});
test('native index filters one variant, groups, sorts globally, counts and pages without loss', async()=>{
    const db=await require('./fixture-db.cjs')();
    const read=async(input={},language='en',channel='1')=>{
        const {sql,values}=pageQuery(channel,language,'USD',catalogInput.parse(input),[]);
        return (await db.query(sql,values)).rows;
    };
    try {
        for(const table of ['search_index_item','product','product_variant','product_channels_channel','product_variant_channels_channel',
            'product_variant_price','product_translation','facet','facet_value','facet_channels_channel','facet_value_channels_channel'])
            await db.query('CREATE TABLE '+table+' AS TABLE public.'+table);
        for(const q of ['ruun','Ruu','ruuun','Ruun Chiffon Garbasaar','Garbasaarka Ruun ee shiifoonka ah','Classic Crepe Abaya','Wrap Abaya']) {
            const rows=await read({text:q});
            assert.equal(rows.length,1,q);
        }
        for(const q of ['zxqzzx','????','red jacket','black jacket xzz','%']) assert.equal((await read({text:q})).length,0,q);
        for(const q of ['abaya','abayas','abya','cabaayado']) assert.equal((await read({text:q},'so')).length,4,q);
        assert.equal((await read({text:'black abaya size M under $70'})).length,1);
        assert.equal((await read({text:'Waxaan rabaa cabaayad madow oo ka yar $70.'},'so')).length,1);
        assert.equal((await read({collection:'jackets'})).length,4);
        assert.equal((await read({},'en','12345')).length,0);
        assert.deepEqual((await read({ids:['7','4','2'],take:2})).map(r=>r.id),['7','4']);
        const many=await read({sort:'price-asc'});
        const pages=[];
        for(const page of [1,2,3]) pages.push(await read({sort:'price-asc',take:4,page}));
        assert.deepEqual(pages.flat(),many);
        assert.equal(many[0].total,12);
        assert.deepEqual(await read({take:4,page:999,sort:'price-asc'}),pages[2]);
        const [first]=await read({text:'ruun'});
        assert.equal(first.variants.length,3);
        await db.query('UPDATE search_index_item SET "priceWithTax"=99999 WHERE "productVariantId"=$1',[first.variants[0]]);
        const filtered=await read({text:'ruun under $70'});
        assert.ok(!filtered[0].variants.includes(first.variants[0]));
    } finally {await db.end();}
});
