# MUDAN | Phase 05.2

MUDAN is a local English and Somali storefront with a Vendure backend and a Next.js frontend. The Dashboard manages products and the homepage. Payments are simulated and development mail is delivered to files. No deployment is configured.

## What this baseline preserves

- Guest checkout, a bilingual customer account menu and a private Favorites page.
- A product heart requests sign-in from guests. A valid, explicit save can resume after authentication. Opening the header heart does not itself save a product. Cancelling sign-in leaves the bag intact.
- Favorites belong to the verified customer and active channel. Each customer may save up to 100 products per channel with an optional variant. Saving reserves no inventory. Adding to the bag keeps the favorite.
- Phase 04.1 Dashboard branding, bilingual checkout validation and mobile purchase controls.
- Native Dashboard customer records with private service notes, a channel-specific follow-up queue and simulated payment totals.
- Optional email and WhatsApp discount preferences on the English and Somali profile pages. No marketing is sent.
- [Sales → Business reports](docs/business-reports.md) for simulated collections, full-period product rankings, buyer cohorts and current channel snapshots.

## Start here

From the provisioned Windows workspace, open PowerShell in the project root and run `.\MUDAN.ps1 start`. Once ready, open the [English storefront](http://127.0.0.1:3001/en), [Somali storefront](http://127.0.0.1:3001/so) or [Dashboard](http://127.0.0.1:3000/dashboard/).

Run `.\MUDAN.ps1 check` to verify the local services and catalog. Use `.\MUDAN.ps1 status` for process details, `.\MUDAN.ps1 restart` to restart the stack and `.\MUDAN.ps1 stop` to shut down. For hot reload, stop the built stack first and run `.\MUDAN.ps1 dev`. See [Local development](docs/local-development.md) for builds, database management, troubleshooting and rollback.

## Fresh checkout and source checks

Use Node.js 24 and npm 11 from the repository root. The baseline toolchain is Node 24.19.0, npm 11.17.0, PostgreSQL 18.7, Vendure 3.9.0 and Next.js 16.3.0.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run catalog:test
node --test --test-concurrency=1 scripts/phase04.test.mjs scripts/phase04-1.test.mjs
npm.cmd test -w storefront
npm.cmd run upgrade:validate -w storefront
```

These source checks use no running store. Upgrade tests create temporary Git fixtures. Use the root workspace lockfile for installation. Keep the nested storefront lockfile and upgrade metadata for upstream compatibility.

**A fresh clone does not contain a store database, private settings or Vendure uploads.** Read [Local development](docs/local-development.md) before building or starting the application. The guarded startup requires an independently provisioned Phase 05.1 development database. Never point the checkout at a live store.

## Project map

| Path | Purpose |
| --- | --- |
| `apps/server/src` | API, worker, database guards, five migrations, checkout, Homepage, Favorites and customer care plugins |
| `apps/server/static/email/templates` | Development message templates |
| `apps/storefront/src` | Locale routes, features, GraphQL client and bilingual UI |
| `apps/storefront/public` | Fonts, notices, favicon and SVGs |
| `apps/storefront/tests` | Architecture, i18n, MUDAN and upgrade checks |
| `catalog` | Synthetic catalog inputs, homepage definitions and 14 WebP files |
| `scripts` | Local process management, catalog utilities and regression checks |

## Data and change policy

Keep database files, customer records, generated messages, credentials, runtime uploads and backups outside version control. Keep schema synchronization disabled. Migrations are ordered and must be reviewed together with the local startup guard. The Favorites migration refuses destructive downgrade. Preserve the table and its history during application rollback.

The storefront retains upstream setup notes and the original nested workflow as references. Use the root instructions for MUDAN. No repository-level Actions workflow is enabled by this baseline. Review changed storefront paths relative to the workspace before relying on the upstream Git-diff validator in CI.
