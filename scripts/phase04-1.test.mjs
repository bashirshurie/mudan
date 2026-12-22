import test from 'node:test';
import assert from 'node:assert/strict';
import {saleable} from '../apps/server/src/plugins/homepage/dashboard/availability.ts';

const settings = {trackInventory:true, outOfStockThreshold:2};
const row = {id:'1', sku:'DEMO', trackInventory:'INHERIT', stockOnHand:7, stockAllocated:2,
    useGlobalOutOfStockThreshold:true, outOfStockThreshold:1};
test('exclude untracked stock and follow tracking overrides', () => {
    assert.equal(saleable({...row,trackInventory:'FALSE'},settings),null);
    const disabled = {...settings,trackInventory:false};
    assert.equal(saleable(row,disabled),null);
    assert.equal(saleable({...row,trackInventory:'TRUE'},disabled),3);
});
test('apply allocations and the effective reserve including backorders', () => {
    assert.equal(saleable(row,settings),3);
    assert.equal(saleable({...row,useGlobalOutOfStockThreshold:false},settings),4);
    assert.equal(saleable({...row,stockOnHand:0},settings),0);
    assert.equal(saleable({...row,outOfStockThreshold:-1,useGlobalOutOfStockThreshold:false},settings),6);
});
