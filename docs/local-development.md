# MUDAN local development

Use Windows PowerShell from the root containing `MUDAN.ps1`. On this machine the VS Code shortcut opens `C:\Projects\MUDAN`. The launcher uses Windows PowerShell and the verified Node.js 24 executable at `.local/node/node.exe`. The PostgreSQL runtime is local to the checkout. For dependency installation and builds, use Node.js 24 and npm 11 on PATH. Use the Windows account that owns the private files. Open a fresh shell without database, cookie, channel, service or Node overrides.

## Daily use

```powershell
Set-Location -LiteralPath 'C:\Projects\MUDAN'
.\MUDAN.ps1 start
.\MUDAN.ps1 check
```

| Command | Behavior |
| --- | --- |
| `.\MUDAN.ps1 start` | Starts the pinned PostgreSQL cluster, compiled Vendure API with Dashboard, worker and built storefront. Safe to repeat. |
| `.\MUDAN.ps1 status` | Shows managed processes and readiness. |
| `.\MUDAN.ps1 check` | Checks database availability, Dashboard, worker, both locales and a catalog query. |
| `.\MUDAN.ps1 restart` | Stops the stack and restarts it in the current mode. |
| `.\MUDAN.ps1 stop` | Drains managed apps and performs a PostgreSQL fast shutdown. Save work first. Open transactions are rolled back. |
| `.\MUDAN.ps1 dev` | Starts development servers with Next.js and Vite hot reload. Vendure TypeScript edits restart the API and worker. |

Stop before changing modes. Both modes use the **same development data**. Use a separately provisioned disposable cluster for mutation tests. Wait for startup to finish before opening the store. The first development compilation can take several minutes. The older `scripts/apps.ps1` commands delegate to this launcher, including database shutdown.

### Development target

| Setting | Local target |
| --- | --- |
| Database endpoint | `127.0.0.1:55434` |
| Database, role and schema | `mudan_dev`, `mudan_dev_owner`, `public` |
| API and Dashboard | `http://127.0.0.1:3000/shop-api`, `http://127.0.0.1:3000/dashboard/` |
| Storefront | `http://127.0.0.1:3001/en` and `http://127.0.0.1:3001/so` |
| Dashboard development server | `127.0.0.1:5173` |

Use a dedicated login with access only to the development database. The startup check needs permission to read `pg_catalog.pg_control_system()` and the migration and administrator tables. Have the development cluster administrator verify the target independently and supply its system identifier from `pg_controldata` or `SELECT system_identifier FROM pg_catalog.pg_control_system()`. Do not grant superuser access to the application or reuse another database's credentials.

## Local files and recovery

- Keep PostgreSQL 18.7 `bin`, `lib` and `share` under `.local/pgsql/`. The only managed data directory is `.local/private/pgdata`. It listens on IPv4 loopback, uses SCRAM authentication and has data checksums enabled. The cluster administrator credential in `.local/private/pgadmin.dpapi` is protected by the provisioning Windows user account. The application connects with a separate non-superuser role.
- Keep `.local/private`, `.local/run`, `.local/logs`, `apps/server/.env` and `apps/storefront/.env.local` private. The launcher writes process records and per-run readiness markers under `.local/run`. Service logs go to `.local/logs`. Generated account and order mail in `apps/server/static/email/test-emails` can contain private links. Use the same browser tab for account verification when resuming a save.
- Keep uploads in `apps/server/static/assets/source` and `preview` at their database-relative paths. Keep database exports and private settings out of Git. A source checkout alone has no working store.
- For a new installation, use the root lockfile and README dependency commands. Place a trusted Node.js 24 Windows executable at `.local/node/node.exe` and provision empty private run and log directories. Restore a trusted Phase 04.2 logical export into a **new, empty** dedicated cluster with matching uploads. Use PostgreSQL 18.7, UTF-8, locale C, the target names above and a fresh role password. Restore as the database owner using `pg_restore --single-transaction --exit-on-error --no-owner --no-acl`. Verify table digests, sequence values, migration history, validated foreign keys and asset hashes before first startup. Avoid copying a live data directory.
- Populate both private environment files from their adjacent examples. Set the verified cluster ID, local credentials, existing administrator identifier, default development channel and independent bootstrap, cookie and revalidation secrets. The bootstrap password does not reset a restored account. Use the existing Dashboard login. New cookie secrets may require signing in again.

### Rebuild after changes

The storefront needs the Shop API for prerendering. Run each command only after the previous one succeeds.

```powershell
.\MUDAN.ps1 stop
npm.cmd run build -w server
.\MUDAN.ps1 start -BackendOnly
npm.cmd run build -w storefront
.\MUDAN.ps1 start
.\MUDAN.ps1 check
```

### Troubleshooting and rollback

- For a port conflict, inspect `Get-NetTCPConnection -State Listen` and resolve the conflict with the owner of the other application. The launcher never kills a listener by port. When a start fails, run `status`, inspect the named log and use `stop` before retrying. Never delete `postmaster.pid` or launcher records to bypass a mismatch.
- On a cluster mismatch, check the data directory and run `.\.local\pgsql\bin\pg_controldata.exe .\.local\private\pgdata`. Compare the system identifier to the independently verified development record before changing settings. Keep synchronization disabled. Never change the guard to accept a different database.
- A failing `check` can reflect a catalog edit. The smoke test expects an in-stock Hodan Merlot M at USD 68 and the matching search entry. For missing pictures, check both upload trees against the asset table. Rebuild after changing the API URL or public settings.
- For rollback, stop this stack, confirm the HTTP ports are free and keep this database intact. Start the preserved original installation with its own launcher from its original folder. Use only one application stack at a time. Changes made after the transfer remain in their respective databases. Reconcile them before another cutover. Never point this checkout at the rollback database or downgrade Favorites.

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
