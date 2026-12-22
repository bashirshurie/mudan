---
type: minor
areas:
  - site
  - products
  - collections
  - search
  - cart
  - platform.vendure
---

## Intent
Restore the MUDAN storefront, its editable collection and its Vendure bag.

## Invariants
- Match facets per variant, group by product before pagination and preserve editor order.
- Keep Shop API reads fresh, guest orders private and local storage limited to wishlist IDs.

## Integration guidance
Preserve the locale detail slot, option code mappings, local font licenses and scoped MUDAN styles. Keep the standalone detail route in sync with its intercepted view.

## Verification
Exercise filters, modal history, Dashboard freshness and separate guest sessions on an isolated production copy.
