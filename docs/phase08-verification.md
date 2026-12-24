# Phase 08 verification

24 December 2026 · MUDAN · Consolidated Windows installation

Gemini 3.5 Flash-Lite is enabled for opt-in shopping assistance on the installed store. The Dashboard and both storefront languages retained the setting after a full launcher restart. The storefront starts each new chat and search session with Gemini unchecked. A fresh checkout keeps the provider disabled and contains no API key.

## Live comparison

The two approved synthetic checks used the Vendure Shop API. Without opt-in, both languages returned three available size M jackets below $70. Gemini classified the approved phrase as a comparison in each language. Vendure checked the variants again and calculated the $3 difference between the Imaan in Ivory ($56) and Hani in Camel ($59).

| Language | Approved phrase | Goal | Successful attempts | Reported tokens |
| --- | --- | --- | --- | --- |
| English | price difference | compare | 1 of 1 | 67 |
| Somali | farqiga qiimaha | compare | 1 of 1 | 71 |

Only the language and a fixed phrase were used as shopper signals. The live examples cover comparison. Provider outages, limits and invalid replies were tested with mocks. Finalization used no additional inference requests.

## Persistence and operating limits

The owner confirmed a dedicated Free Tier project with no linked billing account. No provider quota or billing setting was changed. MUDAN cannot independently verify account billing. Keep the project unbilled and follow the [Free Tier operating guide](ai-search.md) if eligibility or quotas change.

| Check | Before controlled restart | After controlled restart |
| --- | --- | --- |
| Dashboard | Configured · Opt-in | Configured · Opt-in |
| English and Somali Shop API | Available | Available |
| Rolling limits | 5 per minute, 40 per 24 hours | 5 per minute, 40 per 24 hours |
| Provider attempts and successes | 2 attempts, 2 successes | 2 attempts, 2 successes |
| Reported tokens | 138 | 138 |

The application allows one in-flight request and applies a 12-second session interval. Errors count against the budget. The assistant and smart search serve local results during timeouts, offline operation, provider errors, quota exhaustion and cooldown. The application does not retry or switch models.

## Local checks

| Suite | Passed |
| --- | ---: |
| Catalog inputs | 10 |
| Phase 04 | 8 |
| Storefront | 40 |
| CRM, reporting, campaigns and SEO | 42 |
| AI assistance and search | 41 |
| **Total** | **141** |

All automated tests passed with zero failures, cancellations or skips. The server, Dashboard and storefront type checks, storefront lint and upgrade validation also passed. The approved application build generated 74 storefront pages. Finalization retained that build and changed only tests, documentation and private installation settings. See [validation commands](local-development.md#validation).

- The launcher verified the PostgreSQL identity, administrator, six migrations, Dashboard, worker, both storefronts and indexed catalog search. Catalog verification covered 12 products, 156 indexed variants, 14 previews and three collections.
- Chrome checks covered English and Somali at 1366 × 768 and 390 × 844, keyboard focus, reset, opt-in, filters, variant links, mobile purchase controls and the private indexing guard. The Dashboard showed the saved limits and zero SEO findings across 34 localized pages.
- All 45 protected sections matched the original baseline, including the 39 upload files. These comparisons exclude the AI settings, usage and budget entries that change during operation.
- The security review checked administrative permissions, channel isolation, restricted provider input, public settings, credential exclusions, compiled client assets and service logs. No credentials were detected in the reviewed files. Browser bundles contained no provider endpoint or server credential markers.

Production deployment and public indexing remain disabled. The detailed operational evidence stays outside Git.
