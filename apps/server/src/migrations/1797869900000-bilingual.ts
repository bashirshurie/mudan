import { MigrationInterface, QueryRunner } from 'typeorm';

// Frozen initial translations. Keep slugs, option codes and all English records intact.
const styles = [
    ['hodan-crepe-abaya', 'Cabaayadda Hodan ee kareebka ah', 'Cabaayad si dabacsan u dhacaysa oo ka samaysan kareeb jilicsan.', 'Kareeb aan dhalaal lahayn', 'Gacanta ku dhaq biyo qabow, kuna qalaji hadhka.'],
    ['imaan-tailored-jacket', 'Jaakadda Imaan ee si gaar ah loo tolay', 'Jaakad sinta gaadha oo leh qoor laablaaban iyo badhammo madow. Garbaha ballaadhan ayaa kuu oggolaanaya inaad hoosta ka xidhato funaanad khafiif ah.', 'Cudbi tolmo dadban leh oo la dahaadhay', 'Si qallalan u nadiifi, kuna sudh surwaal-laale ballaadhan.'],
    ['ruun-chiffon-garbasaar', 'Garbasaarka Ruun ee shiifoonka ah', 'Garbasaar khafiif ah oo jilicsan, geesahana si dhuuban looga laabay. Laba jeer laab si uu si fiican kuu asturo.', 'Shiifoon khafiif ah', 'Gacanta ku dhaq biyo qabow, hawadana ku qalaji.'],
    ['layla-embroidered-abaya', 'Cabaayadda Layla ee daabacan', 'Ubaxyo yaryar ayaa lagu xardhay darafyada gacmaha. Gacmaha ballaadhan ayaa si qurux badan uga dul dhacaya cabaayaddan dheer.', 'Kareeb Nida', 'Gudaha u rog oo gacanta ku dhaq. Uumi yar ku sim.'],
    ['ayan-modal-garbasaar', 'Garbasaarka Ayan ee moodaalka ah', 'Garbasaar ballaadhan oo hawo gudbiya, geesahana faraqyo yaryar ku leh. Tolmadiisu waxay ka ilaalisaa inuu siibto.', 'Maro moodaal ah oo la tolay', 'Gacanta gooni ugu dhaq, kuna qalaji meel siman.'],
    ['idil-wrap-abaya', 'Cabaayadda Idil ee la isku duubo', 'Suun ay isku maro yihiin ayaa dhexda qabta. Iyada oo furan ku dul xidho dirac ama dhinaca ka gunti.', 'Kareeb la maydhay', 'Si tartiib ah biyo qabow ugu dhaq, dabadeed sudh si ay u qalasho.'],
    ['sagal-suede-jacket', 'Jaakadda Sagal ee u eg haragga jilicsan', 'Jaakad jilicsan oo leh qoor fiiqan, jeebab dusha laga tolay iyo garbo hoos u dhacaya. Waxaad ku dul xidhan kartaa dhar dheer.', 'Maro u eg harag jilicsan', 'Meesha wasakhdu gaadho maro jilicsan ku tirtir.'],
    ['safa-chiffon-garbasaar', 'Garbasaarka Safa ee shiifoonka ah', 'Garbasaar khafiif ah oo dheer, geesahana si fiican looga tolay. Ku lammaani cabaayadda Hodan.', 'Shiifoon jilicsan', 'Gacanta gooni ugu dhaq, kuna sudh meel uu ku qalalo.'],
    ['najax-longline-jacket', 'Jaakadda dheer ee Najax', 'Jaakad dheer oo si toos ah u dhacaysa, lehna laba saf oo badhammo dahabi ah iyo qoor si qurux badan loo laabay.', 'Maro suudh oo dahaadhan', 'Si qallalan oo keliya u nadiifi.'],
    ['nasra-satin-garbasaar', 'Garbasaarka Nasra ee saataniga ah', 'Garbasaar siman oo si khafiif ah u dhalaalaya. Darafyada sida dadban loo jaray ayaa si jilicsan garabka uga dhacaya.', 'Saatan', 'Gacanta ku dhaq biyo qabow iyo saabuun khafiif ah.'],
    ['amal-drape-abaya', 'Cabaayadda Amal ee laalaabka leh', 'Gacmo lakabyo leh iyo qaabka ballaadhan ee kaftanka ayaa marada u yeelay laalaab dhaadheer oo garabka ka soo bilaabma.', 'Kareeb jilicsan', 'Si tartiib ah biyo qabow ugu dhaq, dabadeed sudh si ay u qalasho.'],
    ['hani-trench-jacket', 'Jaakadda gaaban ee Hani', 'Jaakad gaaban oo leh qoor ballaadhan oo laablaaban iyo suun dhexda laga hagaajin karo.', 'Cudbi gabardiin ah', 'Si qallalan u nadiifi, uumi yarna ku sim.'],
];
const names: Record<string, string> = {
    Category: 'Qaybta', Color: 'Midabka', Size: 'Cabbirka', Abayas: 'Cabaayado', Jackets: 'Jaakado',
    Garbasaar: 'Garbasaar', 'One size': 'Hal cabbir', Merlot: 'Casaan madow', Black: 'Madow',
    Mocha: 'Bunni qaxwo', Almond: 'Yicib', Camel: 'Midabka geela', Espresso: 'Bunni madow',
    Ivory: 'Caddaan kareem ah', Mist: 'Cawl khafiif ah', Navy: 'Buluug madow', Olive: 'Cagaar saytuun',
    Rose: 'Casaan ubaxeed',
};
const campaign = {
    title: 'Xulashada Ciidda Saxaraha', eyebrow: 'Xilli cusub', tagline: 'Quruxda aad mudan tahay.',
    alt: 'Shiifoon casaan madow ah iyo cabaayad dabayshu lulayso oo ku dhex jira bacaadka cadceeddu iftiimisay',
    actionLabel: 'Ka dukaamayso xulashada', featuredHeading: 'Dhar cusub', lookLabel: 'Iibso labbiskan',
    lookDescription: 'Isku lammaani cabaayadda Hodan iyo garbasaarka Safa ee casaanka madow ah. Mid walba gooni ayaad u iibsan kartaa.',
};

export class Bilingual1797869900000 implements MigrationInterface {
    async up(q: QueryRunner) {
        await q.query(`ALTER TABLE product_translation ADD COLUMN "customFieldsLocalfabric" varchar(255),
            ADD COLUMN "customFieldsLocalcare" text, ADD COLUMN "customFieldsLocalalt" varchar(255);
            CREATE TABLE mudan_receipt ("orderId" integer PRIMARY KEY REFERENCES "order"(id) ON DELETE CASCADE,
                "sessionId" integer NOT NULL);
            UPDATE global_settings SET "availableLanguages" = concat_ws(',',nullif("availableLanguages",''),'so')
                WHERE NOT ('so'=ANY(string_to_array("availableLanguages",',')));
            UPDATE channel SET "availableLanguageCodes" = concat_ws(',',nullif("availableLanguageCodes",''),'so')
                WHERE code='__default_channel__' AND NOT ('so'=ANY(string_to_array("availableLanguageCodes",',')))`);
        for (const [slug, name, description, fabric, care] of styles) {
            const [base] = await q.query(`SELECT t."baseId" id,t.name,p."customFieldsShowncolor" color
                FROM product_translation t JOIN product p ON p.id=t."baseId" WHERE slug=$1 AND "languageCode"='en'`, [slug]);
            if (!base) continue;
            await q.query(`INSERT INTO product_translation ("baseId","languageCode",slug,name,description,
                "customFieldsLocalfabric","customFieldsLocalcare","customFieldsLocalalt")
                SELECT $1,'so',$2,$3,$4,$5,$6,$7 WHERE NOT EXISTS
                (SELECT 1 FROM product_translation WHERE "baseId"=$1 AND "languageCode"='so')`,
                [base.id, slug, name, description, fabric, care, name + ' · ' + (names[base.color] ?? base.color)]);
            const variants = await q.query(`SELECT t."baseId" id,t.name FROM product_variant_translation t
                JOIN product_variant v ON t."baseId"=v.id WHERE v."productId"=$1 AND t."languageCode"='en'`, [base.id]);
            for (const variant of variants) {
                let suffix = variant.name.slice(base.name.length).trim();
                for (const [label, translated] of Object.entries(names)) suffix = suffix.replace(label, translated);
                await q.query(`INSERT INTO product_variant_translation ("baseId","languageCode",name)
                    SELECT $1,'so',$2 WHERE NOT EXISTS
                    (SELECT 1 FROM product_variant_translation WHERE "baseId"=$1 AND "languageCode"='so')`,
                    [variant.id, name + ' · ' + suffix]);
            }
        }
        for (const table of ['product_option','product_option_group','facet','facet_value','collection']) {
            const collection = table === 'collection';
            await q.query(`INSERT INTO ${table}_translation("baseId","languageCode", name${collection ? ',slug,description' : ''})
                SELECT t."baseId",'so',coalesce($1::jsonb->>t.name,t.name)${collection ? ',t.slug,t.description' : ''}
                FROM ${table}_translation t WHERE t."languageCode"='en' AND NOT EXISTS
                (SELECT 1 FROM ${table}_translation s WHERE s."baseId"=t."baseId" AND s."languageCode"='so')`, [names]);
        }
        await q.query(`UPDATE settings_store_entry SET value=jsonb_set(value::jsonb,'{so}',
            $1::jsonb || coalesce(value::jsonb->'so','{}'::jsonb))::json WHERE key='mudan.homepage'`, [campaign]);
        for (const [code, en, so, info, detail] of [
            ['mudan-delivery','Mogadishu delivery','Gaadhsiinta Muqdisho','1–2 days','1–2 maalmood'],
            ['mudan-pickup','Hodan pickup','Ka qaado Hodan','Free collection','Bilaash ku qaado'],
            ['mudan-mobile','Demo Mobile Money','Lacagta moobilka ee tijaabada ah','Simulation only','Tijaabo keliya'],
            ['mudan-cash','Cash on delivery or collection','Lacag caddaan ah markaad hesho','Due at handoff','Bixi markaad la wareegto'],
        ]) {
            const shipping = ['mudan-delivery','mudan-pickup'].includes(code);
            const table = shipping ? 'shipping_method' : 'payment_method';
            const column = shipping ? 'shippingMethodId' : 'paymentMethodId';
            const existing = await q.query(`SELECT id FROM ${table} WHERE code=$1`, [code]);
            if (existing.length) continue;
            const [method] = shipping ?
                await q.query(`INSERT INTO shipping_method(code,calculator,checker,"fulfillmentHandlerCode")
                    VALUES ($1,$2,$3,'manual-fulfillment') RETURNING id`, [code,
                    {code:'mudan-rate',args:[{name:'rate',value:code==='mudan-pickup'?'0':'400'},{name:'threshold',value:'7500'}]},
                    {code:'default-shipping-eligibility-checker',args:[{name:'orderMinimum',value:'0'}]}]) :
                await q.query('INSERT INTO payment_method(code,handler,enabled) VALUES ($1,$2,true) RETURNING id',
                    [code,{code,args:[]}]);
            await q.query(`INSERT INTO ${table}_channels_channel ("${column}","channelId")
                SELECT $1,id FROM channel WHERE code='__default_channel__'`, [method.id]);
            await q.query(`INSERT INTO ${table}_translation ("baseId","languageCode",name,description)
                VALUES ($1,'en',$2,$3),($1,'so',$4,$5)`, [method.id,en,info,so,detail]);
        }
    }
    async down() { throw new Error('Restore a matching private pre-migration backup to a separate database.'); }
}
