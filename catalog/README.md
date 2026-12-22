# MUDAN | Phase 02 catalog

These are import inputs for the local university demo. Use the separate Phase 02 prompt. The package contains synthetic merchandise, stock, prices and AI-generated images from the approved MUDAN prototype. There is no runtime code or database export.

## Product data

- `catalog.json` lists 3 collections, 11 color swatches and 12 products in the original display order.
- Each product has its own color and size choices. The 8 garments have 18 variants each. The 4 garbasaar styles have 3 variants each, all in One size. There are 156 distinct SKUs.
- `priceInCents` is an integer in USD minor units. A value of 6800 targets a displayed price of USD 68.00. Check the channel's tax settings before import.
- `initialStock` is a starting quantity for a newly created variant. Existing stock, orders, allocations and operator edits take priority. Do not sum or reset existing inventory.
- Reuse the Phase 01 product at slug `hodan-crepe-abaya` and variant `MUDAN-HODAN-MER-M`. This SKU is already included in the 156. Reconcile names, IDs, option assignments and assets before creating records.
- The 12 product images show one color per style. Keep them as product-level images. The remaining colors have swatches only. The paths are relative to this directory.

## Homepage data

`homepage.json` contains the desktop and mobile banner, merchandising text and product references. Resolve the symbolic target `all-products` to the real internal catalog destination in the app. Resolve slugs to product relations where available. The initial New Arrivals list follows the original product order. Keep these settings editable in Vendure.

## Import conventions

These JSON files are inputs for a validated project importer. They are not direct uploads to Vendure's CSV importer. Use only the intended local MUDAN channel. Parse the JSON from disk in the importer rather than copying every row into chat. After import Vendure owns the live data. Do not bundle the source JSON in the storefront.
