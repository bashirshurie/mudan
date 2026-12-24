---
type: minor
areas:
  - site
  - products
  - search
  - platform.i18n
  - platform.vendure
---

## Intent

Add English and Somali shopping help and explicit intelligent search to the existing catalog.

## Invariants

Retain native search, facet URLs, the private indexing guard and exact variant selections. Only a submitted, opted-in request may use the server's provider. Never put a provider key in the storefront.

## Integration guidance

Keep the ShoppingGuide, ShoppingMatches and ShoppingRequest operations with search. Preserve session change notifications, the native dialog's focus behavior, and the intersection of eligible variant IDs with Vendure search hits before pagination.

## Verification

Run the Phase 08 suite. Try a black abaya in M below $70, switch language and remove the budget. Check the variant link and try the assistant in local mode at mobile width.
