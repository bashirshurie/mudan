import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryFee } from '../apps/server/src/plugins/demo/rates.ts';
import { readFileSync, globSync } from 'node:fs';
import { parse } from '@formatjs/icu-messageformat-parser';

for (const [amount,fee] of [[6800,400],[7499,400],[7500,0],[13600,0]]) {
    test('Mogadishu rate for ' + amount + ' discounted cents', () => {
        assert.equal(deliveryFee(amount), fee);
        assert.equal(deliveryFee(amount,0), 0);
    });
}
test('Rate and threshold are configurable', () => {
    assert.equal(deliveryFee(7500,250,8000),250);
    assert.equal(deliveryFee(8000,250,8000),0);
});

test('Both catalogs have valid ICU messages and the same substitutions', () => {
    function args(text) {
        const names = new Set();
        function visit(item) {
            if (typeof item === 'object' && item) {
                if (item.type && typeof item.value === 'string') names.add(item.value);
                Object.values(item).forEach(visit);
            }
        }
        visit(parse(text));
        return [...names].sort();
    }
    function compare(en,so) {
        if (typeof en === 'string') {
            assert.ok(so.trim());
            assert.deepEqual(args(en),args(so),en);
        } else {
            for (const key of Object.keys(en)) compare(en[key],so[key]);
        }
    }
    const modules = globSync('apps/storefront/src/**/messages/en.json');
    assert.ok(modules.length >= 12);
    for (const file of modules) {
        compare(JSON.parse(readFileSync(file,'utf8')), JSON.parse(readFileSync(file.replace('en.json','so.json'),'utf8')));
    }
});
