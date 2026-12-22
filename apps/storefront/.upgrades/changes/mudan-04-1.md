---
type: patch
areas:
  - products
  - checkout
  - site
  - tooling
---

## Intent

Keep Somali navigation, purchase controls and checkout feedback readable on small screens.

## Invariants

The store owns the copy. Preserve the localized option codes, server pricing, bag lock and session privacy.

## Integration guidance

Retain the scoped modal and navigation styles. Keep contact validation in sync with the Vendure demo resolver, including pickup and the email rule.

## Verification

Run the checkout tests, check the Somali header at 851 px and test the Mocha M purchase controls at 390 by 844 px in an isolated store.
