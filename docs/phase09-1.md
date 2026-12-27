# Storefront review · Phase 09.1

Start the existing installation with the root launcher. Keep the store on loopback, indexing disabled and all checkout details fictional.

## Customer accounts

Use the same registration form in both languages. Enter a name, email and matching passwords. An optional phone number retains its leading zeros. The server chooses the registration policy. A browser cannot opt into private authentication.

In a fresh installation, leave `MUDAN_PRIVATE_DEMO_REGISTRATION=false`. Native email verification stays enabled. The private demonstration requires an explicit true value and both `APP_ENV=local` and `MUDAN_SITE_MODE=local` in the server settings, the server launcher marker, the verified loopback database and the default Shop channel. The launcher uses production builds locally. The build mode alone never enables this policy.

Vendure validates and hashes the password and creates an unverified customer. The private Shop strategy enrolls only new identities, refuses guest and staff collisions, and uses Vendure’s native password check. The storefront confirms the rotated session with a matching active customer before resuming the bag, checkout or Favorites. Membership gives no evidence of mailbox control. Communication consent and campaign metrics keep their verification checks.

Review each pending local signup separately before adding it to `MUDAN_PRIVATE_PENDING_CUSTOMER`. Each entry contains the user ID, customer ID, native method ID and user creation epoch in milliseconds, joined by colon characters. Separate entries with commas and leave this setting empty by default. Require matching local signup evidence, one unprivileged customer, one native credential and no previous orders, addresses or activity. Enrollment happens only after the existing password succeeds. Never transfer private settings, sessions, users or local credentials into production. Disable the flag and restart to reject local sessions. Native verification then remains necessary for pending accounts.

Phone fields accept ASCII digits, including leading zeros. Keep numbers as strings. Registration and profile contacts can be empty. A saved address requires a phone. The existing 40-character profile ceiling is shared across these forms. No national prefix or national minimum is imposed. WhatsApp eligibility retains its separate CRM rules. Existing nonconforming saved values can be left unchanged. A broader numbering or country-code change requires owner review.

### Returning to a sign-in tab

The storefront checks whether the incoming Shop session already identifies a user. A guest bag follows its shopper through authentication. If a different tab signed in, the form starts a fresh authentication request without passing the previous shopper's session to Vendure. Failed attempts leave the cookie unchanged. Successful attempts install a new cookie only after the active customer matches the submitted address. Always test an already-open sign-in form as well as a clean browser context.

For a temporary local review, set `MUDAN_LOGIN_DIAGNOSTICS=1` in the launcher's PowerShell process environment before starting the stack. The loopback storefront logs only sign-in stages, result types and flags. A normal restart from a fresh shell disables this trace. Keep logs private.

### Ask MUDAN

The localized launcher floats over the existing shopping routes. The same dialog opens as a bottom sheet up to 850 pixels and a corner panel on wider screens. Closing retains the conversation within the current shopper session. Check Escape, close, focus return, bag actions and purchase controls when changing the navigation or product layout.

## Merchandising

Use Catalog → Homepage for both images, bilingual copy, featured order and accurate product associations. The approved shopping photograph supersedes the previous faceless desert brief. Use a 3:1 desktop banner with open space on the left. The 4:5 mobile image places the subject in the upper 59.6% and reserves the remaining ivory area for live copy. Preserve the face, bag and complete logo. Leave Shop the look empty until the pictured products have been confirmed.

In Products, attach up to three ordered images. Use verified variant assets for colour-specific photography. Without that association the storefront describes the product photograph separately from the selected variant.

Use `MUDAN_FEATURED_COUNT` and `MUDAN_PAGE_SIZE` in the private storefront configuration to adjust the defaults of eight and twelve within the supported range of 1–24. The first page loads one batch. Load more appends a page and updates history. Refreshing a page URL fetches that page directly. Previous returns to the preceding page. The drawer applies filters on confirmation, with a localized result count after submission.

## Data procedure

The Phase 09.1 content script is specific to the reviewed consolidated data. Keep the private recovery dump and original journal together. Never run the catalog importer to rename products. Preserve all stable slugs, SKUs, asset keys and independent campaigns.

1. Verify the local cluster and capture a fresh protected-data comparison and a private recovery dump. Verify its archive listing and full decompression.
2. Run `node scripts/catalog/phase09-content.cjs plan` to prepare a private journal and check the updates in a rolled-back transaction. Inspect any mismatch before proceeding.
3. Run `node scripts/catalog/phase09-content.cjs apply` once and `node scripts/catalog/phase09-content.cjs check`. Repeating apply checks the journal and skips already-applied values. The journal updates product, variant and index text together. The bilingual lookup map is in `scripts/catalog/phase09-names.json`.
4. Use the root stop, build and check sequence in [local development](local-development.md). Run the sequential suites there. With Playwright available to Node and Chrome installed, run `node scripts/phase09-browser.cjs` for anonymous storefront checks.

The original copy journal predates the approved homepage artwork. Restore that saved homepage before running a full journal check or rollback. Protect any subsequent edits first. With the database running under the launcher, run `node scripts/catalog/phase09-content.cjs rollback` using the original journal. Unexpected intervening changes abort the operation. Restore the matching pre-phase source and local option, then use the documented stop, build and check procedure. Never replace a live database with a backup merely to undo copy changes.
