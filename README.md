# MUDAN | Bilingual fashion commerce

MUDAN is a local English and Somali storefront with a Vendure backend and a Next.js frontend. The Dashboard manages products and the homepage. Payments are simulated and development mail is delivered to files. Public deployment remains blocked.

## University submission

Start with the [project report and diagrams](docs/report.md), [ten-minute demonstration](docs/presentation.md) and [deployment review](docs/deployment.md). The submission archive includes the final verification record and screenshot examples under review/. The runnable Windows installation depends on a separately provisioned, pinned database. Private records and credentials are excluded.

## Dashboard demonstration

Use the [Phase 09.2 walkthrough](docs/phase09-2.md) for sign-in, catalog editing, homepage previews, simulated orders and customer care. See [local development](docs/local-development.md) for the installed runtime and checks.

## Shopping assistant and intelligent search

Choose **Ask MUDAN** on the [English](http://localhost:3001/en) or [Somali](http://localhost:3001/so) storefront. Try [a black abaya in M under $70](http://localhost:3001/en/search?q=black+abaya+size+M+under+%2470), then remove a filter. The assistant checks live variants and public policies locally. Use [Marketing → AI & Search](http://localhost:3000/dashboard/ai-search) for bilingual messages, synonyms, feature switches and usage.

The consolidated installation offers **Gemini 3.5 Flash-Lite** on the Free Tier. Shoppers can opt in to preference interpretation in chat or smart search. Open Privacy to opt in for the current tab or revoke access. Local mode is the default. Vendure selects variants and calculates prices locally, including when the provider is offline or limited. The shared caps are 5 attempts per minute and 40 per rolling 24 hours.

New installations start with Gemini disabled. Keep the key in the private server environment and use only a verified project with no linked billing account. See the [AI and search guide](docs/ai-search.md) and [Phase 08 verification report](docs/phase08-verification.md).

## Storefront review

See the [Phase 09.1 guide](docs/phase09-1.md) for the local registration option, bilingual catalog changes, review checks and recovery steps.

## Search and sharing

Open [Marketing → SEO management](http://localhost:3000/dashboard/seo) to review English and Somali titles, descriptions, images and page eligibility. See the [SEO walkthrough](docs/seo.md) for previews, permissions and verification. The local demonstration blocks indexing.

## Digital marketing and campaigns

Open [Marketing → Campaigns](http://localhost:3000/dashboard/campaigns) to edit bilingual creative, preview an audience and check attributed orders. Use [Marketing → Promotions](http://localhost:3000/dashboard/promotions) for all discounts. Both the bag and checkout accept Vendure coupons.

The local **Demo · The Hodan Edit** has [English](http://localhost:3001/en/campaigns/hodan-edit) and [Somali](http://localhost:3001/so/campaigns/hodan-edit) pages. This example advertises a product without offering a discount. See the [classroom walkthrough, access rules and metrics](docs/campaigns.md). No marketing messages or advertisements are sent.

## What this baseline preserves

- Guest checkout, a bilingual customer account menu and a private Favorites page.
- A product heart requests sign-in from guests. A valid, explicit save can resume after authentication. Opening the header heart does not itself save a product. Cancelling sign-in leaves the bag intact.
- Favorites belong to the verified customer and active channel. Each customer may save up to 100 products per channel with an optional variant. Saving reserves no inventory. Adding to the bag keeps the favorite.
- Phase 04.1 Dashboard branding, bilingual checkout validation and mobile purchase controls.
- Native Dashboard customer records with private service notes, a channel-specific follow-up queue and simulated payment totals.
- Optional email and WhatsApp discount preferences on the English and Somali profile pages. No marketing is sent.
- [Sales → Business reports](docs/business-reports.md) for simulated collections, full-period product rankings, buyer cohorts and current channel snapshots.

## One local installation

Use localhost for the demo. The equivalent 127.0.0.1 browser addresses work independently. Keep the same hostname when signing in and checking out.

Use Windows PowerShell under the account that owns the project. The root launcher starts the consolidated store. All changes persist locally, including classroom orders, stock movements, saved products, customer care and preferences.

```powershell
Set-Location -LiteralPath 'C:\Projects\MUDAN'
.\MUDAN.ps1 start
.\MUDAN.ps1 check
```

| Service | Address |
| --- | --- |
| Next.js | [English](http://localhost:3001/en) · [Somali](http://localhost:3001/so) |
| Vendure and its queue worker | [Shop API](http://localhost:3000/shop-api) · [Admin API](http://localhost:3000/admin-api) |
| Dashboard served by Vendure | [Sign in](http://localhost:3000/dashboard/) · [Business reports](http://localhost:3000/dashboard/business-reports) |
| Native PostgreSQL 18.7 | `127.0.0.1:55434` · `mudan` · `public` |
| Uploads | `apps/server/static/assets` served at `http://localhost:3000/assets/` |

Use `.\MUDAN.ps1 status`, `.\MUDAN.ps1 restart` and `.\MUDAN.ps1 stop` for the whole system. The Dashboard uses the same port as the backend. See [local development](docs/local-development.md) for private administrator access, rebuilds, troubleshooting and offline recovery files.

## Working with the source

Use the root lockfile, Node.js 24 and npm 11. After changing code, stop the running installation and rebuild it. The launcher starts the API before Next.js prerenders the storefront, then leaves the complete system running.

```powershell
.\MUDAN.ps1 stop
npm.cmd run build
.\MUDAN.ps1 check
```

For a checkout without dependencies, use `npm.cmd ci --ignore-scripts --no-audit --no-fund` from the root first. A source checkout omits the populated cluster, private environment files, native runtime and uploads. Keep these local. The six schema migrations cannot recreate the store's data. Preserve the nested storefront lockfile and upgrade metadata for upstream compatibility.

Run [the regression and type checks](docs/local-development.md#validation) on the installed system. All mail goes to local files, and the payment methods simulate transactions without contacting a provider.

## Project map

| Path | Purpose |
| --- | --- |
| `apps/server/src` | API, worker, database guards, six migrations, checkout, Homepage, Favorites, customer care, reports, campaigns, SEO and shopping assistance |
| `apps/server/static/email/templates` | Development message templates |
| `apps/storefront/src` | Locale routes, features, GraphQL client and bilingual UI |
| `apps/storefront/public` | Fonts, notices, favicon and SVGs |
| `apps/storefront/tests` | Architecture, i18n, MUDAN and upgrade checks |
| `catalog` | Synthetic catalog inputs, homepage definitions and 14 WebP files |
| `scripts` | Local process management, catalog utilities and regression checks |

## Data and change policy

Keep database files, customer records, generated messages, credentials, runtime uploads and backups outside version control. Keep schema synchronization disabled. Migrations are ordered and must be reviewed together with the local startup guard. The Favorites migration refuses destructive downgrade. Preserve the table and its history during application rollback.

The storefront retains upstream setup notes and the original nested workflow as references. Use the root instructions for MUDAN. No repository-level Actions workflow is enabled by this baseline. Review changed storefront paths relative to the workspace before relying on the upstream Git-diff validator in CI.
