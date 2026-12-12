# Billing software imports

The product imports **generic CSV and Excel (.xlsx) exports**. It does **not** claim official integration with Marg, GoFrugal, Busy, Tally or any other vendor.

## How mapping works
Headers are matched case-insensitively after removing punctuation. Recognised aliases:

| Field | Accepted headers |
|---|---|
| Name (required) | medicine name, product, item name, product name, item description, item, medicine, drug name, description, name |
| Composition | generic name, composition, generic, salt, salt composition, content, molecule |
| Strength | strength, potency, dose strength |
| Pack | pack size, pack, packing, pack size unit, unit, pack qty |
| Form | dosage form, form, type, item type |
| Manufacturer | manufacturer, company, mfr, mfg, marketed by, company name, mfg name |
| SKU / code | sku, item code, product code, code, barcode, item id |
| Quantity | quantity, qty, stock, closing stock, available qty, balance, balance qty, closing qty, available, stock qty |
| MRP | mrp, retail price, price, mrp rs, mrp inr, rate, selling price |

Anything else can be mapped manually in the preview, and the mapping saved as a profile for next time.

## Rules
- Without a code column, a stable SKU is derived from name + strength + pack (`AUTO-…`).
- Duplicate codes in one file are all rejected (with row numbers), never silently merged.
- Blank quantity = "unknown" ("Ask at counter"); 0 = out of stock; ≤ threshold = limited stock.
- Formulas, macros and external links are rejected. Max 5 MB, 10,000 rows, 40 columns.
- Modes: **merge** (default), **add only**, **replace** (requires confirmation; missing items are archived, never deleted).

## Exporting from billing software
Use the software's "stock/closing stock report" export to Excel or CSV, with one row per item. Check a sample with the owner before going live; if their headers differ, save a mapping profile.
