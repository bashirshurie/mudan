import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogPath, destination, lifetime, validIntent} from '../../src/features/products/favorite-intent.ts';

const now = 1800000000000;
const item = {productId: '1', variantId: '2', time: now, route: '/product/hodan-crepe-abaya?color=merlot&size=m',
    background: '/collection/abayas?color=merlot&color=black&size=m', scroll: 620, top: 83};

test('a single item retains option codes, repeated filters and scroll positions', () => {
    assert.deepEqual(validIntent(item, now + 1), item);
});

test('expired and future saves cannot replay', () => {
    assert.equal(validIntent(item, now + lifetime), undefined);
    assert.equal(validIntent(item, now - 1), undefined);
    assert.ok(validIntent(item, now + lifetime - 1));
});

test('invalid references and malformed intents fail closed', () => {
    for (const value of ['', '0', '1/2', '2147483648', 42, ['1'], '-1']) {
        assert.equal(validIntent({...item, productId: value}, now), undefined);
        assert.equal(validIntent({...item, variantId: value}, now), undefined);
    }
    assert.equal(validIntent(null), undefined);
});

test('catalog return paths cannot redirect off site or pass account data', () => {
    for (const path of ['https://example.invalid', '//example.invalid', '/\\example.invalid', '/%2fexample.invalid',
        '/product/../sign-in', '/account/profile', '/checkout', '/verify?token=1', '/cart']) {
        assert.equal(catalogPath(path), undefined);
    }
    assert.equal(catalogPath('/search?q=private&size=m&token=1&email=private&color=%2F%2Fbad&sort=price-desc'),
        '/search?size=m&sort=price-desc');
    assert.deepEqual(validIntent({...item, password: 'private', street: 'private', token: 'private'}, now), item);
});

test('ordinary login keeps only recognized internal destinations', () => {
    for (const path of ['/', '/checkout', '/account/orders', '/favorites']) assert.equal(destination(path), path);
    for (const path of ['//example.invalid', '/%5cprivate', '/favorites?redirectTo=/checkout', ['//example.invalid']])
        assert.equal(destination(path), '/');
});
