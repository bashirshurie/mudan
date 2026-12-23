# Business reports

Open [Dashboard → Sales → Business reports](http://127.0.0.1:3000/dashboard/business-reports). Sign in with an existing staff account. The active channel and its currency appear at the top. The available sections depend on the permissions in that channel.

Keep using Insights for the saved overview, latest orders and stock. Use Orders, Customers, Customer Groups and their saved views to manage records. Report links open native customer, product and variant pages. Reports have no write operations, automatic group assignments, outreach, trackers or export.

## Reading a report

Choose Today, the last 7, 30 or 90 days including today, or an inclusive custom interval of 1–366 days. Select one available currency and click **Apply**. Settings last for the current view. **Reset** restores the channel currency, 30 days, 90 days of inactivity, 24 hours of bag inactivity and a USD 150 high-value threshold. Enter an amount explicitly for other currencies. Use **Refresh** to request current results.

The server uses Africa/Mogadishu calendar dates from 1970 onward. Local midnight is 21:00 UTC on the previous day. The previous period has the same number of calendar dates. If today is included, both periods stop at the same local time on the last day. The default Windows installation stores Vendure timestamps without an offset. Keep PostgreSQL and the Node host on the same local time zone. No currency conversion occurs.

The API returns monetary values in minor units. Average order value, mean lifetime net and the 90-day illustration retain fractional minor units. Changes use the unrounded amounts. The Dashboard displays two decimal places for money and one for rates. For example, $126 across 3 orders compared with $314 across 115 orders gives **1438.2%** growth, even though the displayed averages are $42.00 and $2.73. A dash means the denominator or value is unavailable. A zero baseline gives an absolute difference without a relative change.

In **Buyers**, select a segment to list matching customers by lifetime net value, highest first, then by customer ID. For more than ten matches, **Previous** and **Next** appear above the table with the row range and page count. Use Tab and Enter or Space to change pages. Focus returns to the controls when the new rows load.

| Section | What to look for |
| --- | --- |
| Sales | Each inactive, placed, non-cancelled top-level Regular or Aggregate order counts once. Drafts, unplaced bags and seller children are excluded. Value includes discounts, tax and shipping before refunds. Average order value divides this by the order count. |
| Simulated net collected | Settled payments less settled refunds on orders placed in the period. Authorized cash is outstanding. Later settlements or refunds revise the original period. Cancelled orders retain their ledger balance. A fully refunded qualifying order still counts. Negative balances are possible. This is neither settlement-date cash flow nor profit. |
| Products | All qualifying lines ranked by units then ID. Open Variants for SKU and line totals. Recorded prices include tax and prorated discounts before refunds, excluding delivery. Unavailable lines are pooled without names or links. Distinct order counts across products or variants can overlap. |
| Buyers | Each current channel customer ID counts separately, including guests. First-time buyers have no earlier qualifying sale in the currency. Returning buyers do. Two or more orders within the period count toward the repeat rate, even for a new buyer. Unattributed orders remain in store totals. |
| Current customers | Zero, one and at least two qualifying lifetime orders partition current customers. High value uses lifetime realized net at or above the threshold. Inactive requires a sale and at least the chosen number of calendar days since the latest. The two filters can overlap. Guest or registered describes the current account. |
| Retention | Rows group first purchases by local month and flag partial months. After 30 full days of observation, another sale up to and including hour 720 counts once, even outside the acquisition period. Ties use order ID. Waiting buyers stay outside the denominator. |
| Realized and illustrative value | The period buyer mean includes every attributed buyer’s lifetime net to refresh, including zero. The separate illustration averages current net on orders placed from first purchase until just before hour 2,160 across all fully observed buyers in the channel and currency. At least 30 are required. This is a classroom illustration with no individual predictions. |
| Active bags | Current active, non-draft, unplaced bags with a positive line. Last order update is an activity proxy. System writes can affect it. Idle share divides idle bags by all active bags. This is only a possible abandonment signal. |
| Favorites | Channel-wide current distinct savers per product. The API removes products below three savers before pagination. No personal list, customer filter or suppressed total is available. |
| Preferences | Channel-wide effective choices per medium for every current customer. The last CRM event wins, including contact resets. No choice is distinct from opting out. No sending permission follows from this view. |

The three current snapshots ignore placement dates. The bag value is currency-specific. Favorites and preferences cover the channel across currencies. Results are computed on demand. The chart has a **Daily values** table. Use Tab and Enter to navigate and scroll a wide table within its own area.

## Access

| Section | All required permissions |
| --- | --- |
| Sales and active bags | ReadOrder |
| Products and variants | ReadOrder and ReadCatalog |
| Buyers, segments, realized value and retention | ReadOrder and ReadCustomer |
| Preferences | ReadCustomer and ReadCustomerCare |
| Favorites | ReadCatalog and ReadFavoriteInsights |

The Admin query checks the authenticated staff session, live role grants and active channel. No reporting field is added to the Shop API. Vendure adds the dedicated aggregate Favorites permission to SuperAdmin automatically. Ordinary roles keep their assignments. No migration is required.

## Two-minute classroom walkthrough

Use the isolated demonstration or the local review gallery under `.local/phase05-2/evidence/review.html`. Keep example orders and demonstration accounts out of development.

1. **0:00–0:30** · Open Sales for 19 December 2026. Compare the before and after collection screens. Two orders total $140 with a $70 average. The $72 delivery order includes $4 shipping and has a $12 refund. Collecting the $68 pickup changes net receipts from $60 to $128.
2. **0:30–0:50** · Select 3 October 2026 under Products. The earliest order has 200 units. The latest 100 omit it. Open Variants and follow the SKU link.
3. **0:50–1:25** · In Buyers select 19–23 December 2026. One new and one returning buyer give two distinct customers. One orders twice, so repeat is 50%. Open High value, adjust the threshold and reset. Select November 2026 to see one retained out of two eligible and one waiting at the recorded refresh.
4. **1:25–2:00** · Compare the realized mean with the 90-day illustration. Open Active bags, Favorites and Preferences. Explain the inactivity proxy, three-saver rule and the difference between withdrawal and no choice. No customer contact or grouping is required.

The screenshots preserve the demonstration clock. Waiting and inactivity counts change as time passes. For repeatable boundary cases use the fixed-clock tests.

## Isolated checks

Run `node --test --test-concurrency=1 scripts/phase05-2.test.cjs` from the repository root. It requires the dedicated native PostgreSQL 18.7 test cluster at `127.0.0.1:55451` with database `mudan_test_052` and login `lab_owner`. Set `MUDAN_TEST_DB_PASSWORD` and `MUDAN_TEST_CLUSTER_ID` only for the test process after independently checking the cluster. The suite verifies the endpoint, identity and version, creates an isolated schema, and rolls back all of its fixtures. The existing CRM suite uses a different database on the same lab cluster.
