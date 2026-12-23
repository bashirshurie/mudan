# Campaigns

[Marketing → Campaigns](http://127.0.0.1:3000/dashboard/campaigns) controls the bilingual landing page and local preview. [Marketing → Promotions](http://127.0.0.1:3000/dashboard/promotions) controls discounts. Pausing a campaign never disables a promotion. Disable the promotion separately to stop redemption across the store.

## Classroom walkthrough

1. Open **Demo · The Hodan Edit**. Switch between English and Somali in **Local preview**. Try the four creative formats. Copy the local link. These examples only work on this computer.
2. Open the [English page](http://127.0.0.1:3001/en/campaigns/hodan-edit) or [Somali page](http://127.0.0.1:3001/so/campaigns/hodan-edit). Follow **Explore Hodan** or **Eeg Hodan**. Choose Merlot and M. The original example promotion is disabled and its code is hidden.
3. For a discount exercise, use an independently authorized, enabled classroom coupon in Promotions. Choose the promotion on the campaign and check **Publish current coupon** only if it is suitable to advertise. Use the bag or checkout to apply or remove the code. At USD 68 with free pickup, 10% gives USD 61.20. Review the refreshed totals. Stop before placing an order unless you want a permanent simulated purchase.
4. Open the saved campaign, choose the placement dates and currency and click **Refresh figures**. Compare with [Business reports](business-reports.md). For an audience preview, save a draft with Email or WhatsApp and choose a segment. Compare its population with eligible recipients. No contact list or sending action is available.

## Editing

Choose **New campaign**, enter both translations and save a draft. The lowercase hyphenated slug is unique within the channel and cannot change. Each save checks the revision. Refresh before editing again if another operator saved first. Pick an existing channel image or omit it. Destinations are Shop all, enabled products or public collections with the same slug in both languages. Missing destinations make the public page unavailable. Text is rendered as plain text.

**Activate / schedule** enables the campaign. Local dates use Africa/Mogadishu (UTC+03). Start is inclusive and end is exclusive. Draft and Archived stay private. Otherwise, an elapsed window is Ended. A disabled publication is Paused. Enabled publications are Scheduled before their start and Active during the window. The public query and selection check the live window on each request. Refresh the Dashboard for current states after a time boundary or a promotion edit. **Archive** keeps reporting history, discards unsaved edits and makes the record read-only.

To feature an active campaign, set **Catalog → Homepage → Internal link** to `/campaigns/hodan-edit` and edit both button labels. Replace it with `/search` or another destination to remove the feature. An inactive campaign target falls back to shopping. The existing homepage has been left as configured.

A campaign needs no promotion. Public coupons require an explicit checkbox, a channel promotion, the current start window and native coupon validation. The published code follows the current linked promotion. Customer and basket eligibility are checked by Vendure. A condition that is not met can leave a code saved without reducing the total. Checkout distinguishes this from invalid, expired and exhausted codes. Automatic promotions still operate independently.

## Vendure 3.9 reuse

| Capability | Native page or API | Decision and verification |
| --- | --- | --- |
| Promotion lifecycle | Marketing → Promotions, `createPromotion` and `updatePromotion` | Use dates, enabled flag and code in the native editor. Tested enable, disable, future start and expired code via API. |
| Coupons and pricing | `applyCouponCode`, `removeCouponCode` and `PromotionService.validateCouponCode` | One bag and checkout control. Isolated Chrome checks in English and Somali returned USD 68 → 61.20 → 68 on pickup. |
| Amounts, conditions and combinations | `order_percentage_discount`, `order_fixed_discount` and `minimum_order_amount` | USD 5 off at a USD 60 minimum gave USD 63. A USD 100 minimum gave no discount. Both qualifying discounts together gave USD 56.20 in the test configuration. No new stacking policy. |
| Product and group targeting | `contains_products`, `products_percentage_discount`, `at_least_n_with_facets`, `facet_based_discount`, `customer_group` and Customers → Customer Groups | Tested the selected variant and a group member versus a guest. Facet criteria were verified in the installed default lists. Collections can be page destinations. The installed defaults have no direct collection condition. No automatic membership changes. |
| Limits | `usageLimit`, `perCustomerUsageLimit` and native checkout revalidation | Verified global exhaustion after placement and a separate one-use limit for a registered group member. |
| Merchandising | Catalog → Homepage, native assets and channel translations | Reuse the stored banner and widen its internal target options. Verified original homepage, active asset and localized destination. |
| CRM and reporting | Account → Profile, Customers, Sales → Business reports | Reuse current contacts, preference history, buyer segments, placement periods and settled receipts. Tested opt-in, withdrawal, reset, cancellation and partial refund. |

## Channel permissions

| Action | Required grants together |
| --- | --- |
| List, view and preview campaigns | ReadCampaign, ReadCatalog and ReadPromotion |
| Save, activate, pause or archive | All view grants plus ManageCampaign |
| View campaign performance | All view grants plus ReadOrder |
| View audience estimates | All view grants plus ReadOrder, ReadCustomer and ReadCustomerCare |
| Edit a native discount | Native ReadPromotion and the corresponding CreatePromotion or UpdatePromotion |
| Change a homepage link | Existing ManageHomepage and catalog access |

Use Vendure roles in the active channel. Only the native SuperAdmin role receives new grants automatically. Campaign resolvers check active admin sessions, channel memberships and current database grants. The Shop API exposes only localized active copy, the optional image preview and available public code. The selection mutation returns a validated shop path. It takes no order ID, medium, customer, price or discount.

## Reading results

- **Link attribution** starts when the shopper presses the campaign button. A page request, reload, copied code or UTM value alone earns no credit. The latest valid button selection replaces the earlier selection for that shop session and channel. An invalid selection is ignored. An existing bag must match. Otherwise the order must have been created after selection. A failed payment can be retried. Logout, login with a new session, an account change or 24 hours of elapsed time prevents reuse. Abandoned bags earn no sales.
- **Placement** consumes the selection within the existing demo checkout transaction. It checks the active campaign, channel, session and order again. The frozen row contains the order, channel, campaign and selected medium. Session and timing details are removed. A unique order constraint permits one attribution only. Subsequent orders need another selection. No visit, reach, conversion or return-on-ad-spend figures are estimated.
- **Sales** use the [Business Reports definitions](business-reports.md) per currency and placement date. Count inactive placed top-level Regular and Aggregate orders once. Exclude drafts, unplaced bags, seller children and cancellations from order count and placed value. Placed value includes discounts, tax and shipping before refunds. Settled refunds and net simulated collections include the actual receipts of cancelled orders. Net equals settled payments less settled refunds. A refund updates the original placement period.
- **Redemptions** count distinct non-cancelled channel sales in the period carrying both the linked native promotion and its current coupon code. This figure follows the current association and code, including when several campaigns share one coupon. It can overlap link sales. Never add it to campaign totals.
- **Audience** uses current channel customers and the existing Buyers definitions. First in period uses the selected window. One-time and repeat use lifetime placed sales. High value uses lifetime net (default USD 150). Inactivity uses calendar days since the latest sale (default 90). Choose an explicit threshold for another currency. Email and WhatsApp each require a verified, non-deleted user, a usable current destination and the latest affirmative choice for that medium. Withdrawal, a changed destination and no choice are ineligible. Refresh for current counts. Social and search show segment population only.

## Preservation and rollback

`Campaigns1798010000000` adds `mudan_campaign` and `mudan_campaign_link` plus their constraints and indexes. Existing commerce tables, pricing and stock are unchanged. The server verifies the database before and after migration. Schema synchronization remains off. Run the [serial rollback tests](local-development.md#validation) for isolated checks.

For an operational rollback, pause campaigns and replace campaign homepage targets. Leave independent promotions as the owner intended. To remove the application feature, stop with `.\MUDAN.ps1 stop` and prepare a reviewed source rollback that retains the consolidated launcher, the sixth migration, its history checks and the two tables. Restore the earlier UI and checkout without the campaign hook, remove its plugin registration and retain historical rows. Rebuild with `npm.cmd run build` and verify with `.\MUDAN.ps1 check`. An unmodified five-migration binary will refuse this database. Never drop history, reset the database or restore a retired cluster over newer purchases.
