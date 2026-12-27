import {registerMudanAdmin} from './mudan-admin';
import {api, defineDashboardExtension, useChannel, usePermissions} from './host.js';
import {useEffect, useState} from 'react';

type Look = {productId: string; color: string};
const localized = ['eyebrow','title','tagline','alt','actionLabel','featuredHeading','lookLabel','lookDescription'] as const;
const copyLabels = {
    eyebrow: 'Intro line', title: 'Banner title', tagline: 'Tagline', alt: 'Image description',
    actionLabel: 'Button label', featuredHeading: 'Featured section title',
    lookLabel: 'Look heading', lookDescription: 'Look description',
};
type Page = {
    so?: Partial<Record<(typeof localized)[number], string>>;
    published: boolean; bannerVisible: boolean;
    title: string; eyebrow: string; tagline: string; alt: string;
    actionLabel: string; target: string; desktopId: string; mobileId: string;
    featuredHeading: string; featuredIds: string[];
    lookLabel: string; lookDescription: string; look: Look[];
};
type Choice = {id: string; name: string};
type Item = Choice & {enabled:boolean; optionGroups: {name:string;options:{name:string}[]}[]};
type Image = Choice & {preview: string; type: string};

async function choices<T>(entity: 'products'|'assets', fields: string) {
    const items:T[]=[];
    for (;;) {
        const result=await api.query<Record<string,{items:T[];totalItems:number}>>(
            `query Choices($skip:Int!){${entity}(options:{skip:$skip,take:100,sort:{id:ASC}}){totalItems items{${fields}}}}`,
            {skip:items.length},
        );
        items.push(...result[entity].items);
        if(items.length>=result[entity].totalItems || !result[entity].items.length) return items;
    }
}
const loadPage=async ()=>(await api.query<{getSettingsStoreValue:Page}>(
    '{ getSettingsStoreValue(key:"mudan.homepage") }'
)).getSettingsStoreValue;

function HomepageEditor() {
    const [page,setPage]=useState<Page>();
    const [saved,setSaved]=useState<Page>();
    const [products,setProducts]=useState<Item[]>([]);
    const [assets,setAssets]=useState<Image[]>([]);
    const [message,notify]=useState('Loading…');
    const [language,setLanguage]=useState<'en'|'so'>('en');
    const [busy,setBusy]=useState(false);
    useEffect(()=>{
        let current=true;
        Promise.all([loadPage(),choices<Item>('products','id name enabled optionGroups{name options{name}}'),
            choices<Image>('assets','id name preview type')]).then(([settings,items,images])=>{
            if (!current) return;
            setPage(settings); setSaved(settings); setProducts(items); setAssets(images.filter(a=>a.type==='IMAGE'));
            notify(settings?'':'Homepage unavailable. Check channel permissions and initialization.');
        }).catch(()=>notify('Homepage access unavailable.'));
        return ()=>{current=false;};
    },[]);
    if (!page) return <p className="p-6">{message}</p>;
    const preview=language==='so'?{...page,...page.so}:page;
    const dirty=JSON.stringify(page)!==JSON.stringify(saved);
    const patch=(changes:Partial<Page>)=>{setPage({...page,...changes});notify('Unsaved changes');};
    const field='w-full rounded-md border bg-background p-2 text-sm';
    function input(key:keyof Page,label:string) {
        return <label className="grid gap-1 text-sm">{label}
            <input className={field} value={String(page![key])} maxLength={250} required
                onChange={e=>patch({[key]:e.target.value})}/>
        </label>;
    }
    function imageSelect(key:'desktopId'|'mobileId',label:string) {
        const image=assets.find(a=>a.id===page![key]);
        return <label className="mudan-art">{label}
            <select className={field} required value={page![key]} onChange={e=>patch({[key]:e.target.value})}>
                <option value="">Choose an image</option>
                {assets.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <div className="mudan-frame" data-mobile={key==='mobileId'}>
                {image ? <>
                    <img src={image.preview} alt={preview.alt}/>
                    <div lang={language}>
                        <small>{preview.eyebrow}</small><b>{preview.title}</b>
                        <span>{preview.tagline}</span><em>{preview.actionLabel}</em>
                    </div>
                </> : <span>Choose an image to preview</span>}
            </div>
        </label>;
    }
    const colors=(id:string)=>products.find(p=>p.id===id)?.optionGroups.find(g=>g.name==='Color')?.options??[];
    function picker(kind:'look'|'featured') {
        const entries=kind==='featured'?page!.featuredIds:page!.look.map(l=>l.productId);
        const available=products.filter(p=>p.enabled&&!entries.includes(p.id));
        const update=(indices:number[])=>kind==='featured'
            ?patch({featuredIds:indices.map(i=>entries[i])})
            :patch({look:indices.map(i=>page!.look[i])});
        return <>
            {entries.map((id,i)=>{
                const item=products.find(p=>p.id===id);
                const indices=entries.map((_,index)=>index);
                const move=(to:number)=>{indices.splice(i,1);indices.splice(to,0,i);update(indices);};
                return <div key={id} className="flex flex-wrap items-center gap-3 border-b py-2 text-sm">
                    <span className="flex-1">{i+1}. {item?.name??'Missing product'} {item?.enabled?'':'(hidden)'}</span>
                    {kind==='look'&&<select aria-label="Look color" className="rounded border bg-background p-1"
                        value={page!.look[i].color} onChange={e=>patch({look:page!.look.map((l,j)=>i===j?{...l,color:e.target.value}:l)})}>
                        {colors(id).map(c=><option key={c.name}>{c.name}</option>)}
                    </select>}
                    <button type="button" disabled={!i} onClick={()=>move(i-1)}>Up</button>
                    <button type="button" disabled={i===entries.length-1} onClick={()=>move(i+1)}>Down</button>
                    <button type="button" onClick={()=>update(indices.filter(j=>j!==i))}>Remove</button>
                </div>;
            })}
            <select className={field} value="" aria-label={'Add '+kind+' product'} onChange={e=>{
                const id=e.target.value;
                if(id) kind==='featured'?patch({featuredIds:[...entries,id]}):
                    patch({look:[...page!.look,{productId:id,color:colors(id)[0]?.name??'Default'}]});
            }}>
                <option value="">Add product</option>
                {available.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
        </>;
    }
    return <form className="mudan-home" onSubmit={async event=>{
        event.preventDefault();if (busy || !dirty) return; setBusy(true);
        try{
            if(JSON.stringify(await loadPage())!==JSON.stringify(saved)) {
                notify('Another edit was saved. Refresh before editing.');return;
            }
            const result=await api.mutate('mutation Save($input:SettingsStoreInput!){setSettingsStoreValue(input:$input){result error}}',
                {input:{key:'mudan.homepage',value:page}}) as {setSettingsStoreValue:{result:boolean;error?:string}};
            if(!result.setSettingsStoreValue.result) notify(result.setSettingsStoreValue.error||'Save denied.');
            else {const stored=await loadPage();setSaved(stored);setPage(stored);notify('Homepage saved');}
        }catch{notify('Save failed. Check permissions and try again.');}finally{setBusy(false);}
    }}>
        <header className="flex flex-wrap items-center justify-between gap-4">
            <div><h1 className="text-2xl font-semibold">Homepage</h1>
                <p>Saved version · {saved?.published ? saved.bannerVisible ? 'Published with banner' : 'Published without banner' : 'Unpublished'}</p>
            </div>
            <span role="status">{busy ? 'Saving…' : message}</span>
            <button disabled={busy || !dirty} className="rounded-md bg-primary px-4 py-2 text-primary-foreground" type="submit">
                {!page.published && saved?.published ? 'Unpublish homepage' : page.published && !saved?.published ? 'Publish homepage' : 'Save homepage'}
            </button>
        </header>
        <fieldset disabled={busy} className="grid gap-4">
            <div className="mudan-publish">
                <label><input type="checkbox" checked={page.published} onChange={e=>patch({published:e.target.checked})}/> Published</label>
                <label><input type="checkbox" checked={page.bannerVisible} onChange={e=>patch({bannerVisible:e.target.checked})}/> Show banner</label>
                <p>{!page.published ? 'Saving hides this homepage in both languages.' :
                    page.bannerVisible ? 'Saving updates both languages.' : 'Saving hides the banner in both languages.'}</p>
            </div>
            <section>
                <div className="mudan-preview-head">
                    <h2>Banner preview</h2>
                    <div>{(['en','so'] as const).map(lang => <button type="button" key={lang}
                        aria-pressed={lang===language} onClick={() => setLanguage(lang)}>{lang==='so'?'Somali':'English'}</button>)}</div>
                </div>
                <div className="mudan-previews">
                    {imageSelect('desktopId','Desktop · 3:1')}{imageSelect('mobileId','Mobile · 4:5')}
                </div>
                <p>Approximate layout · Check text, faces and the logo before saving.</p>
            </section>
            <section><h2>English banner</h2>
            <div className="grid gap-4 md:grid-cols-2">
                {input('eyebrow','Intro line')}{input('title','Banner title')}{input('tagline','Tagline')}{input('alt','Image alt text')}
                {input('actionLabel','Button label')}{input('target','Internal link (/search, /product/slug, /collection/slug or /campaigns/slug)')}
            </div>
            </section>
            <section><h2>Shop the look</h2>
            <p>Only link confirmed items in the photograph. Leave this list empty to hide the link.</p>
            {input('lookLabel','Link heading')}{input('lookDescription','Look description')}{picker('look')}
            </section><section><h2>Featured products</h2>
            {input('featuredHeading','Section title')}{picker('featured')}
            </section><section><h2>Somali copy</h2><p>Blank fields use the English text.</p>
            <div className="grid gap-4 md:grid-cols-2">
                {localized.map(key => <label className="grid gap-1 text-sm" key={key}>{copyLabels[key]}
                    <input className={field} lang="so" maxLength={250} placeholder={page[key]}
                        value={page.so?.[key] ?? ''} onChange={e=>{
                            const so={...page.so};
                            if(e.target.value) so[key]=e.target.value; else delete so[key];
                            patch({so});
                        }}/>
                </label>)}
            </div>
            </section>
        </fieldset>
    </form>;
}

function HomepageRoute() {
    const {activeChannel}=useChannel();
    const {hasPermissions}=usePermissions();
    if (!hasPermissions(['ManageHomepage'])) return <p className="p-6">Homepage access unavailable for this channel.</p>;
    return activeChannel?<HomepageEditor key={activeChannel.id}/>:null;
}
defineDashboardExtension({
    routes:[{path:'/mudan-homepage',component:()=> <HomepageRoute/>,
        navMenuItem:{sectionId:'catalog',id:'mudan-homepage',title:'Homepage',requiresPermission:'ManageHomepage'}}]
});

// Branding is optional. The existing editor is registered in both builds.
declare const __MUDAN_ADMIN_BRANDING__: boolean;
if (__MUDAN_ADMIN_BRANDING__) registerMudanAdmin();
