# MUDAN local development

## Phase 10.3 classroom setup

Use the [Dashboard walkthrough](phase09-2.md) with the existing installation. Before the first upgrade, capture a verified private PostgreSQL dump and the matching source revision. The launcher applies migration seven on API startup. Keep the existing private registration settings and loopback configuration.

## Daily use

Use Windows PowerShell as the Windows user who owns the private files. Open a shell without inherited database, service, cookie, channel or Node overrides. The installation runs the compiled applications on IPv4 loopback.

```powershell
Set-Location -LiteralPath 'C:\Projects\MUDAN'
.\MUDAN.ps1 start
.\MUDAN.ps1 status
.\MUDAN.ps1 check
```

| Command | Behavior |
| --- | --- |
| `.\MUDAN.ps1 start` | Start PostgreSQL, the API with its built Dashboard, one worker and Next.js. Repeat to check readiness without launching duplicates. |
| `.\MUDAN.ps1 status` | Show the database and three application process IDs and readiness. |
| `.\MUDAN.ps1 check` | Verify the target, migration history, administrator, Dashboard, worker, both locales and catalog search. |
| `.\MUDAN.ps1 restart` | Drain the apps, stop PostgreSQL cleanly and start the same installation. |
| `.\MUDAN.ps1 stop` | Stop the managed stack. Save work first, as PostgreSQL fast shutdown rolls back open transactions. |
| `.\MUDAN.ps1 build` | Build Vendure and the Dashboard, start the backend and worker, build Next.js against that Shop API and start the storefront. Stop the apps first. |

The root npm commands `start` and `dev` both delegate to the same launcher action. There is no second mode or standalone Dashboard server. For source changes use `.\MUDAN.ps1 stop`, `npm.cmd run build` (the launcher’s build action) and `.\MUDAN.ps1 check`. If a build fails, inspect the output and use `status` and `stop` before retrying. Use Node.js 24 and npm 11 on PATH for builds. Service processes use `.local/node/node.exe`.

### Exit codes and health

The launcher returns 0 when the requested action completes and 1 on a launcher error. `status` reports process state, including stopped components. Use `check` to require a healthy stack. When scripting, read `$LASTEXITCODE` immediately after invoking the launcher.

```powershell
& .\MUDAN.ps1 restart
if ($LASTEXITCODE -ne 0) { throw 'MUDAN restart failed.' }
& .\MUDAN.ps1 check
if ($LASTEXITCODE -ne 0) { throw 'MUDAN health check failed.' }
```

If a wrapper uses `Start-Process -PassThru` on Windows PowerShell 5.1, retain the child process handle with `$null = $process.Handle` before `$process.WaitForExit()`. Otherwise `$process.ExitCode` can be null even after a successful restart. A missing exit code means the wrapper could not observe the result. The installed Next.js storefront exits 143 after the launcher's deliberate SIGTERM and readiness cleanup. The worker and API shut down with 0. Unexpected child exits fail the launcher.

Run `.\scripts\launcher.test.ps1` to verify both entry points with a status query and a deliberate launcher lock conflict. This brief test leaves services running.

Run `.\scripts\launcher-state.test.ps1` to exercise stale records, PID reuse, conflicting listeners and identity checks. It uses temporary text files and simulated Windows and PostgreSQL observations. It never starts a database or changes the installed runtime.

## Addresses and private access

- Prefer the [English](http://localhost:3001/en) or [Somali](http://localhost:3001/so) storefront and [Dashboard](http://localhost:3000/dashboard/). The [numeric English](http://127.0.0.1:3001/en), [numeric Somali](http://127.0.0.1:3001/so) and [numeric Dashboard](http://127.0.0.1:3000/dashboard/) addresses still work. Keep one browser hostname throughout. Each has separate cookies, bags and sign-ins.
- Visit the [Dashboard](http://localhost:3000/dashboard/) on a private screen. Open `apps/server/.env` locally in an editor and use **SUPERADMIN_USERNAME** and **SUPERADMIN_PASSWORD**. Never paste the file into chat, logs, slides or Git. The database login is separate. Editing the file alone cannot reset an existing Vendure account. If you change the password in the Dashboard, update the matching private setting for local tools.
- Select the default channel for the populated catalog and reports. Use **Catalog → Products** for product details, variants, stock and images, **Catalog → Homepage** for merchandising and **Sales → Orders** for simulated payments and fulfillment. The worker processes jobs and generates local email.
- Vendure serves `/admin-api`, `/shop-api`, `/dashboard/` and `/assets/` on port 3000. Next.js serves port 3001 and forwards image paths to the fixed local asset service. Keep `VENDURE_SHOP_API_URL=http://127.0.0.1:3000/shop-api` for server requests. Both services listen on IPv4 loopback only. A browser may try `::1` first and fall back to IPv4. An IPv6-only client needs the numeric IPv4 address.
- Use the four exact HTTP origins in the server example. The original pair of numeric origins is also accepted and expanded to the same four in memory. No wildcard or LAN address is allowed. The Dashboard follows the browser host and port. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3001` for new installations. The original numeric metadata setting remains valid. Rebuild after changing public settings.
- The [private customer policy](phase09-1.md) supports immediate local sign-in with a supplied email. With that policy disabled, view account verification and order messages privately in `apps/server/static/email/test-emails`. Use the same browser tab to follow the local verification link when resuming a save. Never share a message containing a token.

## Permanent data and guards

The active native PostgreSQL 18.7 runtime is `.local/pgsql`. Its primary data directory is `.local/private/primary`. The dedicated, non-superuser login `mudan_app` connects to `mudan` on `127.0.0.1:55434` with the `public` schema and SCRAM authentication. Keep the maintenance credential in `.local/private/primary-admin.dpapi` under the provisioning Windows account. The application uses the two workspace-specific environment files as one configuration. Their adjacent examples contain no credentials.

The active database was promoted from a clean, offline Phase 05.2 copy. Its system identifier is shared with that offline source. The launcher checks the primary path, system identifier field, executable, PID, start time and port. The API and worker also verify the actual SQL endpoint, database, role, privileges, PostgreSQL version and cluster ID in a read-only connection before startup. They require the configured SuperAdmin, Favorites, follow-ups, preference events, contact-change trigger and the exact migration history below. Keep synchronization disabled.

1. `Init1797852406959` creates the base schema.
2. `Catalog1797854759868` adds product fields and swatches.
3. `Bilingual1797869900000` updates the catalog and commerce configuration.
4. `Favorites1797970000000` adds customer and channel scoped Favorites.
5. `CustomerCare1798000000000` adds follow-ups, preference events and the contact-change trigger.
6. `Campaigns1798010000000` adds channel campaigns and their order attribution. Keep both tables.
7. `OrderContact1798400000000` adds the nullable `order.customFieldsContactemail` column (180 characters). Only the API pre-migration check accepts the exact preceding six with this column absent. The API, worker and health checks require seven entries and the expected column after migration.

### Order contact and recovery

A new guest may check out normally. An account holder can sign in from checkout or return to the bag without signing in. A matching guest-only address cannot prove identity. Correct a typo, use a different address under your control or contact staff. Never link an old guest record by email. The storefront keeps delivery and payment choices in the tab for the same order. It does not save typed names, email or street in browser storage. Review the details again after authentication.

Signed-in customers can edit the order contact at checkout. The receipt and Account → Orders use the saved value. Sales → Orders → Email details shows the order contact and the linked account email for staff with the corresponding permissions. Older orders have no recorded contact. File-only demo mail continues to use the customer record. A contact address grants no access or consent.

For application rollback, stop the stack and preserve a fresh backup. Revert the affected UI and checkout behavior while keeping the seventh migration, its startup checks and column. Rebuild and check both hosts. The previous six-entry guard rejects a migrated database. Never drop the column or overwrite live data to roll back a view. Restore a private dump only into a separate, approved recovery environment.

Only `apps/server/static/assets/source` and `preview` supply the store’s original and preview files. Keep their database-relative paths. The 17 files in `catalog/` are checked by `scripts/catalog/inputs.sha256.json`. The importer expects existing data and can change it. Do not use import, access or exercise commands to initialize or health-check the installation.

### Troubleshooting and recovery

After a Windows restart or interrupted shutdown, run `.\MUDAN.ps1 start` and then `.\MUDAN.ps1 check`. Before a planned shutdown, save your work and use `.\MUDAN.ps1 stop` when convenient.

- `status` reports stale records without clearing them. `check` fails while required services are stopped. Neither action starts services.
- The launcher verifies the recorded workspace, service identity, creation time, process command, markers and listener ownership. A missing process or a demonstrably newer holder of its PID can indicate a stale record. After conflict checks, `start`, `restart`, `stop` and `build` move only stale application records and their matching markers to `.local/run/stale-<id>/`. A reused PID never receives a stop request.
- For a stale primary PID, the pinned cluster, recorded data directory and port must match. Port 55434 must be free, no managed PostgreSQL process may remain and `pg_ctl status` must confirm the server is stopped. The launcher leaves `postmaster.pid` in place. PostgreSQL may warn that another server might be running before it checks the lock and performs crash recovery. Wait for startup and verify `check`. Never remove the lock by hand.

- Inspect `.local/logs/primary.log`, service logs and `.local/run` under the owning account. The launcher refuses unidentified processes or conflicting listeners. Check `Get-NetTCPConnection -State Listen` and the reported process owner. Never stop a process solely by port or PID.
- On a database mismatch, compare `.\.local\pgsql\bin\pg_controldata.exe .\.local\private\primary` with the independently verified system identifier. Check `pg_ctl status` with that same data directory, the PID file’s recorded path, port and start time, Windows boot time, running executables and the log. Do not delete process files or change a pin to suppress a failure.
- The old development cluster at `.local/private/pgdata`, its original maintenance credential, the retired settings and service records in `.local/private/retired-dev` and the phase source directories remain offline for recovery. The original development PID predates a Windows reboot. Its cluster may need native crash recovery if ever restored. The old test database in the promoted cluster has connections disabled. Do not run legacy phase scripts or start old clusters alongside this stack. They do not sync.
- The full catalog verifier compares the original catalog and merchandising inputs with the installed store, allowing for existing stock allocations. The catalog smoke test checks the indexed, in-stock Hodan Merlot M at USD 68. If the administrator changes that listing, inspect the product and test expectations. For missing images, check both file paths against the asset table. Rebuild after changing a public URL.
- Keep the original data, recovery files, logs, uploads and private environment files outside version control. Do not downgrade Favorites or customer care. A fresh clone alone cannot recreate the populated store.

## Customer care

In the Dashboard, open **Customers → Customers** and select a record. Customer overview follows the native contact form. A guest has no linked user. The existing Registered badge indicates an unverified account. Use **Private service note** to record a staff-only note in Customer history. Use **Schedule follow-up** or open **Customers → Follow-ups**. Due dates use the Mogadishu calendar. An identical open subject and date for the same customer and channel represent one task.

| Operation | Required permissions in the current channel |
| --- | --- |
| Open customer and view native history | ReadCustomer |
| Add private service note | ReadCustomer and UpdateCustomer |
| See order details and simulated net payments here | ReadCustomer and ReadOrder |
| Read the queue, next task and marketing choices | ReadCustomer and ReadCustomerCare |
| Create, reschedule, complete or reopen a task | ReadCustomer, ReadCustomerCare and ManageCustomerCare |

Vendure maintains all assignable permissions on SuperAdmin. Ordinary roles receive no new grants. The API checks the active channel, customer membership and staff identity. Non-default channels require existing customer membership. The default channel retains Vendure's normal assignment behavior.

Under **Account → Profile**, a verified customer can choose email and WhatsApp independently. No choice is assumed. The phone field updates Vendure's existing customer contact. Editing a destination clears its recorded choice across channels, even if the old value is restored. Consent records are append-only through the API. Campaigns use these choices for aggregate previews only. Staff cannot opt customers in.

## Marketing

Use [Marketing → AI & Search](http://localhost:3000/dashboard/ai-search) for assistant settings, synonyms, usage and lower limits. The consolidated installation offers opt-in Gemini interpretation. Follow the [Free Tier guide](ai-search.md) for private configuration, restart checks, fallback and rollback. The Git examples keep external processing off.

Use [SEO management](seo.md) for localized metadata, search and sharing previews, the page audit and the local sitemap. Leave `MUDAN_SITE_MODE` unset or set it to `local`.

Use **Marketing → Campaigns** for links, content and results. Manage discounts independently in **Marketing → Promotions**. Follow the [campaign guide](campaigns.md) for permissions, what counts as a sale, coupon examples and how to pause an offer.

## Business reports

Open **Sales → Business reports** in the [Dashboard](http://localhost:3000/dashboard/business-reports). See the [metric definitions, permissions and classroom walkthrough](business-reports.md). For the populated December example choose a custom range covering 19 December 2026. Current snapshots and relative date windows change over time.

## Validation

Run from the root with the installation running. See [Phase 09.1](phase09-1.md) for the private customer registration workflow and browser checks. The first four commands work without PostgreSQL. The CRM, reporting, campaign, SEO and AI search suites independently check the local cluster and SQL identity, create a schema in an uncommitted transaction, exclude `public` from the search path, and roll back their fixtures. Run them serially. They do not start an application or require another database. The automated Phase 08 tests use a mocked provider and consume no live quota.

```powershell
npm.cmd run catalog:test
node --test --test-concurrency=1 scripts/phase04.test.mjs scripts/phase04-1.test.mjs
npm.cmd test -w storefront
npm.cmd run upgrade:validate -w storefront
node --test --test-concurrency=1 scripts/phase05-1.test.mjs scripts/phase05-2.test.cjs scripts/phase06.test.cjs scripts/phase07.test.cjs
node --test --test-concurrency=1 scripts/phase08.test.cjs
node --test --test-concurrency=1 scripts/phase09-1.test.cjs
node --test --test-concurrency=1 scripts/dependency-security.test.cjs scripts/phase10-3.test.cjs
npm.cmd run check-types -w server
.\apps\server\node_modules\.bin\tsc.cmd --noEmit -p apps/server/tsconfig.dashboard.json
npm.cmd run check-types -w storefront
npm.cmd run lint -w storefront
npm.cmd run catalog:verify
.\MUDAN.ps1 check
```

For classroom practice use synthetic registrations, guest details and simulated payments only. Changes through either application are real local writes. A restart preserves them, including inventory allocations and analytics.
