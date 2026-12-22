---
type: minor
areas:
  - site
  - products
  - authentication
  - checkout
  - cart
  - platform.vendure
  - platform.i18n
---

## Intent
Keep guest checkout direct and give signed-in customers a private Favorites list in each channel.

## Invariants
- Read membership from the authenticated Shop API. Never import legacy device IDs.
- Replay only an explicit, unexpired save after successful authentication. Preserve Vendure's active order merge rules.

## Integration guidance
Keep the Favorites extension and its additive migration with the storefront. Regenerate Shop API types and retain the locale detail slot.

## Verification
Use a separate database, synthetic accounts and independent browser contexts for migration, isolation, guest purchase and reload checks.
