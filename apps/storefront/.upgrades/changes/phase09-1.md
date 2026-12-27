---
type: patch
areas:
  - search
  - products
  - account
  - authentication
  - checkout
  - site
  - platform.vendure
---

## Intent

Keep bilingual merchandising, catalog pages and private demo registration aligned with Vendure.

## Invariants

- Group after variant filters. Keep navigation and URL search terms together.
- Keep external preferences optional and never send arbitrary messages.
- Only the private Shop strategy may start a local session for an enrolled, unverified customer. Require a rotated session and matching active customer. Keep native verification enabled.
- Pass guest sessions through sign-in to merge bags. Start a fresh authentication request when the existing Shop cookie already identifies a user.
- Keep the assistant out of navigation flow and off cart and checkout pages. Reuse the modal panel and restore focus to the floating button.

## Integration guidance

Keep the Shop API extensions and GraphQL types together. Review the index joins when changing Vendure search engines. Retest query navigation from a prefetched homepage on Next.js upgrades.

## Verification

- Run the local validation sequence and Phase 09.1 regression suite. Check both languages, registration with a supplied email, repeat login, a pending login in an already-open tab, and Dashboard image selection. Test the launcher with keyboard and touch at the mobile breakpoint.
