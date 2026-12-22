# Local development

## Prerequisites

Use a separate local PostgreSQL 18.7 instance with a private, populated Phase 04.2 development database and matching Vendure upload files. Use synthetic records. This repository contains no service installer, production configuration or database export. The checkout can be placed anywhere. Use a fresh terminal without inherited database, service, cookie or channel overrides.

### Development target

| Setting | Local target |
| --- | --- |
| Database endpoint | `127.0.0.1:55434` |
| Database, role and schema | `mudan_dev`, `mudan_dev_owner`, `public` |
| API and Dashboard | `http://127.0.0.1:3000/shop-api`, `http://127.0.0.1:3000/dashboard/` |
| Storefront | `http://127.0.0.1:3001/en` and `http://127.0.0.1:3001/so` |
| Dashboard development server | `127.0.0.1:5173` |

Use a dedicated login with access only to the development database. The startup check needs permission to read `pg_catalog.pg_control_system()` and the migration and administrator tables. Have the development cluster administrator verify the target independently and supply its system identifier from `pg_controldata` or `SELECT system_identifier FROM pg_catalog.pg_control_system()`. Do not grant superuser access to the application or reuse another database's credentials.

1. Install dependencies from the root using the README. Keep the two application directories as siblings. The Dashboard reads the storefront favicon and uses workspace dependencies.
2. Create private `apps/server/.env` and `apps/storefront/.env.local` from the adjacent examples. These files must remain ignored. Supply fresh development credentials, an independent cookie secret, development administrator settings, the development cluster ID and a revalidation secret. Use the development channel token. Keep secrets out of client-visible variables.
3. Have PostgreSQL running independently. Confirm no other application owns the local HTTP ports. Place matching development uploads under `apps/server/static/assets/source` and `preview`, preserving the relative paths referenced in the asset table. Cache files are regenerated.
4. In Windows PowerShell, run the following from the repository root. Start the API before building the storefront because prerendering needs the Shop API.

```powershell
npm.cmd run build -w server
.\scripts\apps.ps1 backend
npm.cmd run build -w storefront
.\scripts\apps.ps1 start
.\scripts\apps.ps1 check
```

Wait for each step to succeed. The launcher uses Node on PATH, keeps managed process IDs and logs in `.local/` and leaves PostgreSQL under separate management. Stop only the managed application processes with `.\scripts\apps.ps1 stop` before rebuilding. For development, use `npm.cmd run dev:server` and `npm.cmd run dev:storefront` in separate terminals after provisioning the same isolated settings.

`check` includes the original catalog-specific Shop API assertion for a stocked Hodan Merlot M at USD 68. A changed catalog may fail that assertion even if HTTP endpoints respond. Generated mail under `apps/server/static/email/test-emails` may contain account links. Read it only locally and follow a registration link in the same tab if resuming a pending save.

## Startup and database limitations

The configuration limits Vendure to the dedicated development endpoint, database, role, schema and loopback origins. Before the API can invoke Vendure migrations or the worker can start its queues, a read-only preflight checks PostgreSQL version, cluster identity, endpoint, database, role, an administrator, the Favorites table and this exact history.

1. `Init1797852406959` creates the base schema.
2. `Catalog1797854759868` adds product fields and swatches.
3. `Bilingual1797869900000` applies translations to existing catalog records and configures commerce methods.
4. `Favorites1797970000000` adds customer and channel scoped Favorites.

Ordinary startup intentionally refuses a blank or partially migrated database. The repository has no end-to-end seed procedure for an empty cluster. Migrations alone do not recreate the imported catalog, merchandising edits, inventory, staff or asset relationships. The historical catalog importer assumes pre-existing product and variant identities, tax and channel settings, plus matching local import state. Even its dry run logs in to the API. Do not use it as a bootstrap script. Access and exercise commands create or modify development data.

The 17 files in `catalog/` are checked byte-for-byte by `scripts/catalog/inputs.sha256.json`. Keep additional files outside that folder. The live Vendure catalog is database-backed. Source images alone cannot replace a database-matched asset directory.

## Validation

```powershell
npm.cmd ls --depth=0
npm.cmd run check-types -w server
.\apps\server\node_modules\.bin\tsc.cmd --noEmit -p apps/server/tsconfig.dashboard.json
npm.cmd run check-types -w storefront
npm.cmd run lint -w storefront
```

Run the source tests in the root README as well. Test purchases, registration, sign-in cancellation, cross-account isolation, session expiry and persistence only with separate synthetic accounts and a disposable database. Check both languages. Avoid real payments, messages and customer data.
