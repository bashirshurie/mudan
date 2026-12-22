import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSearchInput, choices, matching, paginate, prices} from '../../src/features/search/search-helpers.ts';
import {groupKey, selectOptions, inStock} from '../../src/features/products/options.ts';

const red = {kind:'color',id:'7',code:'wine'};
const black = {kind:'color',id:'8',code:'black'};
const m = {kind:'size',id:'9',code:'m'};
const xs = {kind:'size',id:'10',code:'xs'};
const facets = [red, black, m, xs];
const variants = [
    {id:'v1', facetIds:['7','9'], priceWithTax:3000},
    {id:'v2', facetIds:['8','10'], priceWithTax:6000},
];
const row = {id:'p',name:'Dress',createdAt:'2026-01',variants};
test('map readable and legacy URLs and preserve collection across facet groups', () => {
    const params = {color:['wine','black'], size:'m', q:'  dress ', page:'3'};
    const input = buildSearchInput(params, choices(params, facets),'dresses');
    assert.deepEqual(input.facetValueFilters,[{or:['7','8']},{and:'9'}]);
    assert.equal(input.groupByProduct,false);
    assert.equal(input.skip,0);
    assert.equal(input.term,'dress');
    assert.equal(input.collectionSlug,'dresses');
    assert.deepEqual(choices({facets:['7','9']},facets),[red,m]);
});
test('never join size and color from different variants', () => {
    assert.deepEqual(matching([row],[black,m]),[]);
    assert.deepEqual(matching([row],[red,black,m])[0].variants,[variants[0]]);
});
test('multiple variant hits count once, unavailable index hits never leak', () => {
    assert.equal(matching([row],[red,black]).length,1);
    assert.deepEqual(matching([row],[red],new Set(['v2'])),[]);
});
test('price boundaries and facet selection apply to the same variant', () => {
    assert.equal(matching([row],[prices[1]])[0].variants.length,2);
    assert.equal(matching([row],[prices[0]]).length,0);
    assert.equal(matching([row],[prices[2]]).length,0);
    const sale={...row,variants:[variants[0],{...variants[1],priceWithTax:2000}]};
    assert.equal(matching([sale],[prices[0],red]).length,0);
});
test('sort and filter across pages and clamp invalid page requests', () => {
    const data = Array.from({length:28},(_,i)=>({...row,id:String(i),variants:[{...variants[0],priceWithTax:2000+100*i}]}));
    assert.equal(paginate(data,{sort:'price-desc'}).results[0].id,'27');
    assert.equal(paginate(data,{sort:'price-asc',page:'3'}).results.length,4);
    assert.equal(paginate(matching(data,[prices[1]]),{page:'50'}).page,2);
    assert.equal(paginate(data,{page:'-1'}).page,1);
    assert.deepEqual(paginate(data,{},true).results,data.slice(0,12));
});
const group = (code, ...codes) => ({code, options:codes.map(code=>({id:code,name:'unrelated',code}))});
const groups = [group('style-color','wine','black'), group('style-size','xs','m')];
const options = (color,size) => ({options:[{id:color},{id:size}]});
const available = [options('wine','m'),options('black','xs')];
const select = q => selectOptions(groups, available, new URLSearchParams(q));
test('valid direct links resolve by code and option ID only', () => {
    assert.equal(groupKey('style-color'),'color');
    assert.equal(select('color=wine&size=m').variant,available[0]);
    assert.equal(select('style-color=black&style-size=xs').variant,available[1]);
});
test('invalid, ambiguous, missing and impossible garment options block purchase', () => {
    for(const q of ['color=wine','size=zzz','color=bad&size=m','color=wine&size=m&size=xs','color=black&size=m']) {
        assert.equal(select(q).variant,undefined,q);
    }
});
test('one size preselects and unavailable stock stays blocked', () => {
    const variant = options('black','one-size');
    const result = selectOptions([groups[0],group('size','one-size')],[variant],new URLSearchParams('color=black'));
    assert.equal(result.variant,variant);
    assert.equal(inStock({stockLevel:'OUT_OF_STOCK'}),false);
    assert.equal(inStock({stockLevel:'UNKNOWN'}),false);
    assert.equal(inStock({stockLevel:'IN_STOCK'}),true);
});
