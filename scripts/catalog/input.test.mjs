import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {directory,validate,inputs} from './input.mjs';

test('all 17 input files match their manifest and the 14 images decode', async()=> {
    const {images}=await inputs();
    assert.equal(images.length,14);
});
const parse=f=>JSON.parse(readFileSync(directory+f,'utf8'));
for (const [name,change] of Object.entries({
    'duplicate SKU':p=>p.variants[1].sku=p.variants[0].sku,
    'invalid price':p=>p.variants[0].priceInCents=68.5,
    'duplicate options':p=>Object.assign(p.variants[1],{size:p.variants[0].size,color:p.variants[0].color}),
    'negative stock':p=>p.variants[1].initialStock=-1,
    'unknown swatch':p=>p.options.Color[0]='Not a color',
    'wrong collection':p=>p.collection='unknown',
    'unsafe image':p=>p.featuredAsset.path='../missing.webp',
    'external CTA':(_,h)=>h.action.target='https://example.invalid',
    'missing reference':(_,h)=>h.featuredProductSlugs[0]='missing',
})) test('rejects '+name,()=>{
    const c=parse('catalog.json'),h=parse('homepage.json');
    change(c.products[0],h);
    assert.throws(()=>validate(c,h));
});

