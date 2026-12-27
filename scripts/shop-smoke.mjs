import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';

const settings = parseEnv(readFileSync(new URL('../apps/storefront/.env.local', import.meta.url), 'utf8'));
const url = settings.VENDURE_SHOP_API_URL;
const sku = 'MUDAN-HODAN-MER-M';
const expected = Number(process.argv[2] ?? 6800);
assert.ok(Number.isSafeInteger(expected) && expected > 0, 'Expected a positive amount in USD cents');
assert.equal(url, 'http://127.0.0.1:3000/shop-api');
assert.ok(settings.VENDURE_CHANNEL_TOKEN === '__default_channel__', 'Unexpected storefront channel');

const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: {
        'Content-Type': 'application/json',
        'vendure-token': settings.VENDURE_CHANNEL_TOKEN,
    },
    body: JSON.stringify({
        query: `query PhaseOne {
            activeChannel { code defaultCurrencyCode availableCurrencyCodes }
            product(slug: "hodan-crepe-abaya") {
                name
                variants { sku currencyCode priceWithTax stockLevel options { name } }
            }
            search(input: { term: "Crepe", collectionSlug: "abayas", take: 100, groupByProduct: false }) {
                items {
                    sku currencyCode
                    priceWithTax {
                        ... on SinglePrice { value }
                        ... on PriceRange { min max }
                    }
                }
            }
        }`,
    }),
});
assert.ok(response.ok, 'Shop API returned HTTP ' + response.status);
const {data, errors} = await response.json();
assert.ok(!errors?.length, 'Shop API returned GraphQL errors. Check the query and local server logs.');
assert.equal(data.activeChannel.code, '__default_channel__');
assert.equal(data.activeChannel.defaultCurrencyCode, 'USD');
assert.ok(data.activeChannel.availableCurrencyCodes.includes('USD'));
assert.equal(data.product?.name, 'Classic Crepe Abaya');
const matches = data.product.variants.filter(item => item.sku === sku);
assert.equal(matches.length, 1, 'Expected one matching variant');
const [variant] = matches;
assert.deepEqual(variant.options.map(option => option.name).sort(), ['M', 'Merlot']);
assert.equal(variant.currencyCode, 'USD');
assert.equal(variant.priceWithTax, expected, 'Unexpected product price in cents');
assert.equal(variant.stockLevel, 'IN_STOCK');
const results = data.search.items.filter(item => item.sku === sku);
assert.equal(results.length, 1, 'Expected one indexed variant');
assert.equal(results[0].currencyCode, 'USD');
const price = results[0].priceWithTax;
assert.equal(price.value ?? price.min, expected, 'Unexpected search price in cents');
assert.equal(price.value ?? price.max, expected, 'Unexpected search price in cents');
console.log(`Anonymous Shop API and search passed for ${sku}, Merlot / M, USD ${(expected / 100).toFixed(2)}, in stock.`);
