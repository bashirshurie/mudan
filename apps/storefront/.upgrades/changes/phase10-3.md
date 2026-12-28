---
type: patch
areas:
  - authentication
  - checkout
  - account
  - site
  - platform.vendure
---

## Intent

Keep browser requests on the selected loopback host. Let shoppers resume a guest bag after signing in and choose an order contact independently of the account.

## Invariants

- Retain the fixed server-to-server Shop endpoint, host-only cookies, explicit origins and local-only registration gates.
- A guest email is never proof of ownership. Keep the guest strategy on both native and demo mutations.
- Persist the contact only on a successfully placed order. Never substitute a current account email for historical data.

## Integration guidance

Apply the additive Vendure migration through the launcher before using the new order field. Keep the Shop introspection declaration in sync. Both receipt routes share the same authenticated query.

## Verification

Exercise both loopback names and languages, failed and canceled login, a returning guest, two accounts and distinct order contacts. Check the Dashboard with order and customer permissions. Run the Phase 10.3 and earlier regression suites in the local guide.
