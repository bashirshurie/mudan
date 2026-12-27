# MUDAN
## A bilingual fashion storefront and retail administration system

University project report · 27 December 2026 · English and Somali · Private demonstration

### 1. Problem and motivation

A shopper may describe a garment in Somali, filter by an English colour name and still need to know whether one specific size can be bought. Searching product names alone can return a garment whose available size and colour belong to different variants. Staff face a related problem when an order is counted as a sale before cash has been collected. MUDAN uses the same transactional catalog for product discovery, checkout and administration. It keeps a shopper’s selection and a merchant’s financial records distinct.

### 2. Objectives and scope

The project aims to support bilingual discovery, preserve the shopper’s selections through sign-in, enforce stock and price checks at purchase, and explain the difference between orders, payments and refunds. The installed catalog has 12 products and 156 variants across three filtered collections. The demonstration uses USD and simulated transactions. It excludes live settlement, advertising sends and public account enrollment.

### 3. Requirements and evaluation

| Requirement | Observable success criterion |
|---|---|
| Bilingual access | Both languages support browsing, account entry, bag and checkout at narrow and wide widths. |
| Relevant search | One eligible variant meets the selected constraints. Pagination has stable ordering. |
| Continuity and privacy | Repeat sign-in restores the same customer’s saved items. Switching accounts never merges another shopper’s bag. |
| Transaction integrity | A changed quote requires a new review. Staff cannot deliver cash orders with money outstanding. |
| Administration | A product reader can inspect the catalog while customer records, reports and product edits remain restricted. |
| Accessibility and reliability | Keyboard dismissal returns focus, feedback is localized and data survives a controlled restart. |
| Maintainability | Extensions use Vendure plugins and native Dashboard facilities. Migration and startup checks protect the installed store. |

No throughput or accessibility certification is claimed. The final verification record reports observed browser checks and their limits.

### 4. Architecture and implementation

The npm workspace separates a TypeScript Next.js storefront from Vendure 3.9.0. Next.js renders localized routes and coordinates the Shop API session. Vendure serves the Dashboard and exposes separate GraphQL APIs for shoppers and staff. The backend owns business decisions. A second process handles queued work, including search indexing. PostgreSQL stores entities and queue records. Files hold uploads, previews and development messages. The Windows launcher checks process identity, the database cluster and startup order.

![Local system architecture](diagrams/architecture.svg)

### 5. Customer modules

The homepage uses different compositions for desktop and mobile. Collection pages, a search drawer, facets and progressive loading support discovery. Product details associate colour, size, availability and price with a variant. The image viewer uses the selected assets in order. A three-slot gallery can contain fewer than three photographs. The interface does not generate missing views.

Guests can build a bag and check out. Favorites require a customer session and do not reserve inventory. Profile, addresses, order history and communication choices belong to the current customer. A return path allows sign-in to continue a pending action.

![Shopping workflow](diagrams/shopping.svg)

### 6. Administration and business management

The Dashboard extends native product and variant forms, labels translated fields and exposes featured-image selection separately from gallery order. Homepage staff can compare both languages and preview screen sizes before publication. Insights presents selectable measures. Order queues use existing order states. Customer care combines contact availability, follow-ups, staff notes and authorized order information. Customer groups organize memberships. A group alone grants no promotion.

Promotions use Vendure rules. Campaigns connect bilingual creative to destination products and attribution. SEO controls previews and page eligibility while the installed storefront blocks indexing. Business Reports separates period transactions from current snapshots. A placed cash order can raise the order total while leaving settled receipts unchanged. The report preserves currency boundaries, date filters and refund treatment. See [report definitions](business-reports.md).

### 7. Data design

The relational design separates product translations, variant combinations, channel prices and location stock. A customer can exist without a user after guest checkout. A matching email address is insufficient to link an authenticated shopper to that record. Order lines retain historical purchase values so that a later product price change need not rewrite a past transaction. The figure is a selected logical model. Technical columns, joins and the full schema are recorded in the six TypeORM migrations.

![Entity relationships](diagrams/erd.svg)

### 8. Authentication, authorization and privacy

Vendure validates credentials. The storefront installs the rotated customer session after checking the active identity. The local private Shop strategy accepts eligible pending accounts under explicit local conditions. It leaves mailbox verification pending. A production application environment disables the exception even if the local site setting is left on. The native launcher also selects an optimized Node build for the classroom, so NODE_ENV alone cannot identify the deployment environment. See [account policy](phase09-1.md).

Staff access is permission-based. The report and CRM plugins check the calling context. The installed Vendure defaults permit image, audio, video and PDF uploads up to 20 MiB. This broad policy needs a narrower allowlist, content inspection and isolated media delivery before public exposure. Production mail, HTTPS sessions and remote secret management require separate qualification.

### 9. Intelligent discovery

The assistant handles bilingual policy and catalog questions locally. It interprets selected filters, matches variants and limits broad requests. Optional external interpretation depends on user consent, server settings and request budgets. Provider failure falls back to local logic. Model output cannot establish availability, change an order or set a price. The tests exercise fallback and eligibility without using a live provider. See [assistant design](ai-search.md).

![Assistant decision paths](diagrams/assistant.svg)

### 10. Simulated commerce

The order plugin checks ownership and compares a submitted review against current totals and lines. The shopper must review a changed quote. The mobile scenario can settle, decline or fail. Cash starts authorized and requires staff collection before delivery. Fulfillment is tracked separately from payment. A simulated mobile refund records a payment adjustment without moving funds.

![Order and fulfillment workflow](diagrams/orders.svg)

### 11. Method and results

The verification used a source snapshot and a custom PostgreSQL backup, followed by regression tests, browser observation, GraphQL assertions and a post-run comparison. Mutating scenarios used temporary schemas with synthetic customers and independent identity sequences. This isolates the checkout and Dashboard exercises from the installed ledger. A separate PostgreSQL instance restored the backup and matched 95 table counts.

All 154 existing regression tests passed. They covered catalog input (10), early shopping and branding rules (8), storefront (40), customer and business logic (42), assistant and discovery (41), and final storefront corrections (13). These totals exclude browser scenarios, TypeScript and build checks. The package’s review/FINAL.md records the remaining results, exit codes and limitations. The production dependency audit returned 85 affected package entries, including two critical. This is a release blocker.

### 12. Installation and reproducibility

Use the [native operating guide](local-development.md) for the prepared Windows machine. The [presentation guide](presentation.md) includes a synthetic data recipe and source-only checks. The portable submission excludes the owner’s cluster, credentials, runtime and uploads. A newly provisioned installation needs a reviewed initialization step before the pinned launcher can start. [Deployment and recovery](deployment.md) describes the separate staging prerequisites.

### 13. Limitations and future work

Prioritize dependency remediation and a reproducible clean database bootstrap. Next, validate remote origins, restricted asset handling, mail verification and encrypted connections on isolated infrastructure. Test on real phones and additional browsers, measure query latency on larger catalogs and review accessibility with users. Additional photography and real payment integration require separate approvals.

### 14. Conclusion and implementation references

The project demonstrates how one catalog can support English and Somali discovery, stock-aware checkout and staff reporting. The most important control is that selection, availability and settlement are verified by the commerce backend. The results support a supervised local demonstration. They do not establish public deployment safety.

Primary sources in the submission are apps/server/src/vendure-config.ts, apps/server/src/local-database.ts, apps/server/src/migrations, apps/server/src/plugins, apps/storefront/src/features, scripts and the root lockfile. Supporting implementation notes include [campaigns](campaigns.md), [SEO](seo.md) and [Dashboard operation](phase09-2.md). Figures are original summaries of those sources. Edit the SVGs directly or regenerate them with `python docs/diagrams/render.py`.
