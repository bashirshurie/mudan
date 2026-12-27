---
type: patch
areas:
  - tooling
  - platform.next
  - platform.vendure
---

## Intent

Patch production dependencies while keeping Next.js on 16 and the Vendure suite on 3.9.0. Use the repository lockfile with Node 24.22 and npm 11.19.

## Invariants

- Keep the existing audit gate, script policy, private registration controls and pinned PostgreSQL checks.
- Keep Next and eslint-config-next on the same release line. Verify both locales and image optimization after changing Next.
- Keep the patched domutils dependency visible in the lockfile. Legacy Cheerio and css-select expect predicates now exported by domhandler. The private compatibility package restores those exports and delegates traversal to domutils 4.1.2.

## Integration guidance

Review the root overrides on each Vendure upgrade. Remove an override once upstream accepts a patched version. Retire the compatibility package when the email and HTML consumers use the new API. Check the installed dependency tree with `npm ls --all` and test email rendering before removing it.

## Verification

Run `npm ci`, `npm audit --omit=dev --audit-level=high` and `node --test scripts/dependency-security.test.cjs` at the repository root. Run the catalog and storefront tests, server and Dashboard type checks, storefront type checking, lint, upgrade validation and the root build. Exercise registration, repeat login, Favorites, checkout, search, privacy settings and reports against a separately provisioned test database.