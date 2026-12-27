# MUDAN Dashboard · Phase 09.2

## Prepare the installed store

Open Windows PowerShell under the installation owner. Keep the store on loopback. Start is safe to repeat.

~~~powershell
Set-Location -LiteralPath 'C:\Projects\MUDAN'
.\MUDAN.ps1 start
if ($LASTEXITCODE -ne 0) { throw 'Startup failed' }
.\MUDAN.ps1 check
if ($LASTEXITCODE -ne 0) { throw 'Readiness check failed' }
~~~

Expect the Dashboard on port 3000, one worker, both storefront languages on 3001 and a passing catalog search. Use [local development](local-development.md) for recovery, the stop and rebuild sequence, and private administrator access. A new checkout lacks the installed catalog, uploads, accounts and database. Never initialize or import over this installation.

Sign in privately at [MUDAN](http://127.0.0.1:3000/dashboard/) before sharing the screen. Use the default channel. Close personal tabs and avoid projecting identifiers, customer contact records or System settings. Use sanitized screenshots for those pages. Session and display preferences can persist even when you only browse. The review ZIP contains examples from isolated test data.

## Five-minute walkthrough

1. **Insights.** Pick the date range, switch between order value, order count and average order, then use Refresh. View values provides a text alternative to the chart. The chart selection is a personal Dashboard preference. Business reports separately explains its date and payment rules.
2. **Catalog → Products.** Inspect an existing product. Keep the slug and SKUs stable. The Category facet under Facet Values drives collection assignment. Translated fabric, care and image descriptions take priority over defaults. Pick images in the library. Use Ctrl while selecting multiple items on Windows. The arrows set gallery order. Make featured chooses the catalog card. The product page shows up to three distinct images, with verified variant photography taking precedence. Remove detaches the image when saved. It does not delete the library file. For a new item, save the product before creating its options and variants. Open a variant to check price, tax, location stock and allocations.
3. **Catalog → Homepage.** Compare the desktop and mobile compositions in English and Somali. The previews approximate the live page. Review the saved status, Published and Show banner before saving. Unpublishing hides the configured homepage for both languages. Hiding the banner preserves the remaining published content. Leave Shop the look empty until associations are confirmed. To demonstrate without publishing, switch preview language and leave the fields alone.
4. **Sales → Orders.** Choose a queue for its recent orders. The full table keeps independent search and state filters. Open the details and check the payment and fulfillment history. All collection is simulated. Cash may ship while authorized. Record simulated cash collection before delivery. Practice state changes only with isolated orders. They affect inventory and reports.
5. **Sales → Business reports.** Use a custom date such as 19 December 2026 with USD. Compare placed value, order count, average order and simulated net collected. Check the daily values and previous period. See [definitions](business-reports.md) for eligibility, refunds and rounding. Do not describe net receipts as profit.
6. **Customers and Marketing.** Check account status, contact availability, latest permitted orders and follow-ups privately. Registration does not establish mailbox verification. A group records membership. It gives no consent to send marketing. Keep memberships, promotions and campaign publications unchanged.
7. **Storefront.** Open [English](http://127.0.0.1:3001/en) and [Somali](http://127.0.0.1:3001/so). Search the catalog, open a product and try Ask MUDAN in local mode. Use Escape and reopen it. Use synthetic shoppers for signup, Favorites, bag and checkout. Follow the [private registration guide](phase09-1.md). Do not carry demo exemptions into another environment.

## Rehearsal and recovery

Use the [sequential checks](local-development.md#validation) after rebuilding. Run launcher checks separately from stop, start or build. When wrapping native commands capture the exit code immediately, propagate the first failure and keep each result. A stopped or failed build requires checking status before retrying. The catalog verifier logs in as staff and can update login timestamps.

Do not save rehearsal edits on the owner's data. Preserve the private pre-phase source archive and matching dump outside the review ZIP. To revert presentation code, compare the saved sources with current changes first, restore only the reviewed Phase 09.2 paths and rebuild using the root launcher. A display preference change alone is no reason to restore a database.
