---
type: patch
areas:
  - account
  - platform.vendure
---

## Intent

Let verified customers choose discount messages by email and WhatsApp separately.

## Invariants

Keep consent optional, session-bound and separate from transactional messages. Preserve an unrecorded choice until explicitly set. A changed destination requires a new choice.

## Integration guidance

Keep the existing profile phone field, authenticated uncached Shop requests, session invalidation and both translations. Regenerate GraphQL types against the matching server.

## Verification

Check the two languages, an absent phone, a changed contact, a repeated save, logout, Back and switching accounts. Confirm guest checkout and Favorites leave consent untouched.
