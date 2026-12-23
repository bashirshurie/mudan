---
type: minor
areas:
  - cart
  - checkout
  - site
  - platform.vendure
---

## Intent

Expose localized campaign pages and Vendure coupon feedback.

## Invariants

Only an explicit campaign CTA can select a link. Vendure owns prices and eligibility.

## Integration guidance

Keep the server action, localized routes and native order review when updating the storefront.

## Verification

Check both locales, keyboard controls, unavailable campaigns, coupon removal and refreshed totals.
