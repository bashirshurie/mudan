---
type: minor
areas:
  - site
  - products
  - collections
  - account
  - search
  - platform.i18n
  - platform.next
  - platform.vendure
---

## Intent

Share one bilingual Vendure publication list between the storefront, Dashboard audit and local sitemap preview.

## Invariants

Keep the installed demo on loopback with noindex, nofollow and a disallow-all robots file. Only exact published translations receive canonical links and language alternates. Private routes and search terms stay out of the sitemap, social cards and structured data.

## Integration guidance

Preserve the Shop schema extension, request-scoped metadata reads, disabled automatic locale links and the Next.js metadata route exports. Keep offers aligned with the product selector and tax-inclusive prices. Never attach authentication to the SEO query.

## Verification

Check the raw HTML head in both languages, JSON-LD prices and stock, the robots response and sitemap after a rebuild. Verify that Dashboard changes appear on refresh and that an unavailable campaign has no sharing metadata.
