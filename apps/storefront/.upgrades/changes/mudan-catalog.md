---
type: minor
areas:
  - site
  - products
  - tooling
  - platform.vendure
---

## Intent
Show manager-published content and product details using the local Shop API.

## Invariants
- Keep specific SKUs and prices request-scoped and preserve the selected options in links.
- Never bundle the catalog seed or administrator credentials.

## Integration guidance
Regenerate the local GraphQL types when changing Vendure fields. Preserve responsive banner media and the product option swatches.

## Verification
Check the published homepage and a multi-variant product after a Dashboard edit on desktop and mobile.

