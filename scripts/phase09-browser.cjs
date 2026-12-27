// Optional, read-only browser regression. Run with Playwright on NODE_PATH and the built local stack.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const base = 'http://127.0.0.1:3001';

async function check(page, lang) {
    const home = base + '/' + lang;
    const grid = page.locator('#catalog:visible .grid > article');
    const search = page.locator('.guide-search:visible input[type=search]');
    const drawer = page.locator('#mast .tools .iconbtn').first();
    await page.goto(home);
    await page.locator('.pagination button').waitFor();
    const launcher = page.getByRole('button', {name: lang === 'so' ? 'Weydii MUDAN' : 'Ask MUDAN', exact:true});
    await launcher.waitFor();
    assert.equal(await page.evaluate(() => document.querySelector('.hero').getBoundingClientRect().top -
        document.querySelector('#mast').getBoundingClientRect().bottom), 0);
    assert.equal((await launcher.boundingBox()).width, page.viewportSize().width <= 850 ? 48 : 56);
    await launcher.focus();
    await page.keyboard.press('Enter');
    const question = page.locator('.guide-form input');
    await question.fill('MUDAN');
    await page.keyboard.press('Escape');
    await question.waitFor({state:'detached'});
    assert.ok(await launcher.evaluate(button => button === document.activeElement));
    await launcher.click();
    assert.equal(await question.inputValue(), 'MUDAN');
    await page.locator('.guide-launch .close').click();
    assert.ok(await launcher.evaluate(button => button === document.activeElement));
    console.log(lang, 'hero placement, launcher, draft, Escape, close and focus passed');
    assert.equal(await grid.count(), 8);
    await page.locator('.pagination button').focus();
    await page.keyboard.press('Enter');
    await grid.nth(11).waitFor();
    assert.equal(new Set(await grid.locator('a.product').evaluateAll(nodes => nodes.map(n => n.href))).size, 12);
    assert.match(page.url(), /page=2/);
    await page.goBack();
    await grid.nth(8).waitFor({state:'hidden'});
    await page.goForward();
    await grid.nth(11).waitFor();
    console.log(lang, 'load more and history passed');

    // A direct visit alone misses the original route cache defect. Navigate from the homepage.
    await page.goto(home);
    await page.waitForLoadState('networkidle');
    await drawer.click();
    await page.locator('[name=q]').fill('ruun');
    await page.locator('[name=q]').press('Enter');
    await search.waitFor();
    await grid.first().waitFor();
    assert.equal(await grid.count(), 1);
    assert.equal(await search.inputValue(), 'ruun');
    await drawer.click();
    assert.equal(await page.locator('[name=q]').inputValue(), 'ruun');
    await page.keyboard.press('Escape');
    await search.fill('zzqxx');
    await search.press('Enter');
    await page.locator('#catalog:visible .empty').waitFor();
    await page.reload();
    assert.equal(await search.inputValue(), 'zzqxx');
    await search.fill('');
    await search.press('Enter');
    await grid.nth(11).waitFor();
    await page.goto(home + '/search?color=black&size=m&price=over-60&q=abaya');
    await grid.first().waitFor();
    assert.equal(await grid.count(), 3);
    await page.locator('#applied .tag').first().click();
    await page.waitForURL(u => !u.searchParams.has('q'));
    assert.ok(page.url().includes('color=black') && page.url().includes('size=m'));
    console.log(lang, 'drawer, alias, smart search, empty state, reload, clear and filters passed');

    await page.goto(home + '/product/ruun-chiffon-garbasaar');
    await page.locator('.colors button').nth(1).click();
    assert.match(page.url(), /color=almond/);
    assert.match(await page.locator('.photo .caption').textContent(), /Rose|ubaxeed/);
    await page.locator('.gallery-main').focus();
    await page.keyboard.press('Enter');
    await page.locator('.gallery-zoom[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.gallery-zoom[open]').waitFor({state:'hidden'});
    await page.locator('.guide-open').click();
    assert.equal(await page.locator('.guide-top [type=checkbox]').count(), 0);
    if (await page.locator('.guide-top summary').count()) {
        await page.locator('.guide-top summary').click();
        await page.locator('.guide-top .guide-consent button').click();
        assert.ok(await page.evaluate(() => sessionStorage.getItem('mudan-privacy') === 'allowed'));
        await page.locator('.guide-top .guide-consent button').click();
        assert.ok(await page.evaluate(() => !sessionStorage.getItem('mudan-privacy')));
    }
    console.log(lang, 'pictured colour, zoom, keyboard and privacy passed');
}

async function main() {
    const browser = await chromium.launch({headless:true, channel:'chrome'});
    try {
        for (const lang of ['en','so']) {
            const page = await browser.newPage({viewport:{width:lang === 'so' ? 390 : 1366,height:844},hasTouch:lang === 'so'});
            await page.route('**/*', route => /^http:\/\/127\.0\.0\.1:300[01]\//.test(route.request().url())
                ? route.continue() : route.abort());
            await check(page, lang);
            await page.close();
        }
    } finally {
        await browser.close();
    }
}
main().catch(error => {console.error(error.message.slice(0,220));process.exitCode=1;});
