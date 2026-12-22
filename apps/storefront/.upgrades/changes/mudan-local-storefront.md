---
type: patch
areas:
  - site
  - tooling
  - products
---

## Intent

Restore the MUDAN storefront on the native Windows development server and show current Dashboard prices.

## Invariants

- Keep the MUDAN wordmark and "Elegance You Deserve." in the site layout.
- Keep product reads request-scoped and sourced from the active Shop API channel.

## Integration guidance

Retain the existing no-store product requests and locale-aware links. Local builds use system fonts and loopback URLs. Keep all credentials outside client settings.

## Verification

- Run the storefront checks and production build.
- Verify the displayed price after a Dashboard edit and a browser refresh against the anonymous Shop API.
