---
type: minor
areas:
  - account
  - authentication
  - cart
  - checkout
  - orders
  - products
  - search
  - platform.i18n
  - platform.vendure
  - site
---

## Intent
Support English and Somali shopping, local accounts and simulated orders.

## Invariants
Preserve the Shop API session, language and variant selection. Only Vendure prices and places orders. Restrict guest receipts to the placing session.

## Integration guidance
Regenerate the Shop API schema after enabling the demo plugin. Preserve the order access strategy, local mailbox and demo-only checkout.

## Verification
Use an isolated database to exercise payment retries, ownership, stock, localization and responsive layout.
