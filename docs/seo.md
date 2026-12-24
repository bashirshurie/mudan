# Search and sharing

This installation is a private classroom demo. The [sitemap preview](http://127.0.0.1:3001/sitemap.xml) lists pages suitable for review. The [robots file](http://127.0.0.1:3001/robots.txt) disallows crawling across the store. Pages use `noindex, nofollow` and the Next.js server also returns an `X-Robots-Tag` header. The launcher requires local mode and loopback addresses. No sitemap submission, tracking service or public sharing service is configured.

## Classroom walkthrough

1. Open [Marketing → SEO management](http://127.0.0.1:3000/dashboard/seo) in the default channel. Compare the number of localized pages with the sitemap candidates. **Findings only** shows records needing attention. A missing image can use a fallback and still qualify. A missing translated name or invalid slug excludes that translation.
2. Filter to **Product** and **Somali** and open Hodan. Try a title, description and social image. Compare the search snippet with the social card. Both previews are approximations. Use **Close** to leave the record without saving.
3. **Save SEO** persists the override for that record and language. Refresh the [Somali product](http://127.0.0.1:3001/so/product/hodan-crepe-abaya) and compare its HTML source with the [English product](http://127.0.0.1:3001/en/product/hodan-crepe-abaya). **Clear overrides** resets the draft. Save again to restore automatic values. Record existing values before a demonstration so you can restore previous customizations.
4. Products and collections also have a **Search and sharing** block in their native forms. SEO edits save separately. Save changes to the underlying content first, then refresh the editor. If another editor has saved since you opened the audit, refresh and review their changes before retrying.
5. Under **Site defaults**, use `{title}` and `{brand}` exactly once in the title template. Supply both fallback descriptions. The default image is optional. Automatic images prefer the record image, then the site image, then the published homepage banner. The keyword list is editorial guidance and contains no measured search volume.

## Collection SEO settings

The default channel uses the following six overrides. Only the **Meta description** and **Social image** fields were saved in SEO management. Titles still come from the collection names and the site template. The original names, descriptions, slugs and featured assets are unchanged.

These values live in the local Vendure Settings Store. A source checkout alone does not install them. To reproduce them in a store with the same catalog, open **Marketing → SEO management**, select **Collection**, choose the language and open the matching row. Leave **SEO title** blank, enter the description, select the asset by filename and choose **Save SEO**.

| Collection | Social image | Meta description |
| --- | --- | --- |
| Abayas | `hodan-crepe-abaya.webp` | Explore the flowing Hodan crepe abaya, the embroidered Layla and the Idil wrap. Compare colours and sizes across the collection. |
| Cabaayado | `hodan-crepe-abaya.webp` | Ka dhex dooro cabaayadda Hodan ee kareebka ah, Layla oo daabacan iyo Idil oo la isku duubo. Isbarbar dhig midabbada iyo cabbirrada. |
| Jackets | `imaan-tailored-jacket.webp` | Compare the tailored Imaan jacket with the longer Najax and the Hani trench. Choose a colour and size for each style. |
| Jaakado | `imaan-tailored-jacket.webp` | Isbarbar dhig jaakadda Imaan ee sida gaarka ah loo tolay, tan dheer ee Najax iyo tan gaaban ee Hani. Dooro midabka iyo cabbirka kugu habboon. |
| Garbasaar · English | `ruun-chiffon-garbasaar.webp` | Browse chiffon, modal and satin garbasaar. Compare the length and width of Ruun, Safa, Ayan and Nasra before choosing a colour. |
| Garbasaar · Somali | `ruun-chiffon-garbasaar.webp` | Ka dhex dooro garbasaar shiifoon, moodaal iyo saatan ah. Isbarbar dhig dhererka iyo ballaca Ruun, Safa, Ayan iyo Nasra intaadan midab dooran. |

## What the storefront shows

- The public Shop query exposes only display fields for eligible records in the active channel. The Dashboard uses the same records for its audit, including translation and content issues. A page needs an exact translation. English and Somali alternates use the two slugs of the same record, with English as the default when both are available.
- The sitemap includes the published homepage, enabled products with enabled channel variants, visible collections and active campaigns with working destinations. It omits private collections, unavailable campaigns, search, filters, cart, checkout, accounts, Favorites, order confirmations and authentication pages. Language links, canonical URLs and social URLs omit query parameters.
- The homepage supplies Organization and WebSite data. Collections and campaigns have page and breadcrumb data. Product details provide a Product, breadcrumbs and one Offer per variant using the Shop API SKU, tax-inclusive price, currency, option URL and stock state. Applying a coupon in a bag does not change the published product price.
- If the SEO read fails, the shopper can still browse with the layout's private defaults. There is no public mode switch in the Dashboard. Local preview checks cannot establish search rankings or how a third party will render a card.

## Permissions and storage

| Operation | Required channel permissions |
| --- | --- |
| Read the audit, fields and previews | ReadCatalog and ReadSeo |
| Save overrides and site defaults | ReadCatalog, ReadSeo and ManageSeo |

The backend checks current administrator membership. Native catalog and campaign edits retain their own permissions. Vendure keeps the SEO value in its existing Settings Store under `mudanSeo.metadata` per channel. The generic settings API treats it as read-only. SEO uses stable record IDs, so a slug edit retains its overrides. Saving SEO does not write product content, inventory, prices or campaign settings.

No schema migration is required. For an application rollback, restore the preceding source revision as a unit and follow the [local stop and build procedure](local-development.md). Preserve the settings and database. Review the settings before enabling this version again.

## Verification

Run `node --test --test-concurrency=1 scripts/phase07.test.cjs` from the repository root with the local installation running. The database test uses the guarded transaction fixture and rolls it back. Follow the [full validation steps](local-development.md#validation) for the storefront, builds and other plugins.
