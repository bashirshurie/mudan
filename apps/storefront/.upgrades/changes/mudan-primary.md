---
type: patch
areas:
  - tooling
  - platform.next
  - platform.vendure
---

## Intent

Keep the local storefront on the same populated database as the native Dashboard and worker.

## Invariants

- The root PowerShell launcher owns one Next.js process on loopback port 3001.
- The Shop API and uploaded images use loopback port 3000 and the default channel.

## Integration guidance

Retain the workspace build, tests and type checks. Run the built storefront through MUDAN.ps1. The root build brings up Vendure before prerendering. Recheck Next.js startup and graceful shutdown on upgrades.

## Verification

Run upgrade validation, tests, lint, type checks, the root build and launcher checks. Verify both locales and images after a controlled restart.
