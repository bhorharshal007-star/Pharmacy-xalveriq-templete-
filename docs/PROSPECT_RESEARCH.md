# Internal: finding pharmacy clients in Uttar Pradesh

**Internal only.** Not part of the Pharmacy Discovery product or the Xalveriq website. Prospect lists stay in `prospects/` (ignored by git) or in a private Google Sheet. Never publish them.

## What to record

Use `prospects/TEMPLATE.csv` (copy it, e.g. `prospects/lucknow-2027-01.csv`), or import it into a private Google Sheet.

| Column | Meaning |
|---|---|
| `store_name`, `city`, `district`, `area` | As shown on the store's public listing |
| `public_phone`, `google_maps_url`, `website_url` | Only business details the store itself publishes |
| `has_website`, `shows_medicine_availability`, `shows_licence_details`, `mobile_friendly` | `yes` / `no`: quick check of their current online presence |
| `source`, `date_found` | Where you found it (e.g. Google Maps) and when |
| `fit_score` | 1–5 (see below) |
| `status` | `new` → `contacted` → `demo booked` → `quoted` → `won` / `not interested` |
| `next_step`, `next_contact_date`, `notes` | What happens next |

Record **business** information only. No customer, patient or personal data.

## Fit score (1–5)

Add one point for each:
1. Independent store (not a chain franchise).
2. No website, or a website without medicine availability.
3. Active listing with recent reviews or photos.
4. In a city you can serve and visit.
5. Phone or WhatsApp number publicly listed for business enquiries.

## Weekly routine with Claude

1. **Research (you):** search Google Maps for e.g. "medical store Lucknow Aliganj". Copy public listing details into the sheet. Claude can't browse listings on its own, and it shouldn't scrape sites.
2. **Clean up (Claude):** ask Claude to remove duplicates, fill `fit_score` from the yes/no columns, and sort by score. Example: *"Read prospects/lucknow-2027-01.csv, remove duplicates by phone, score each row with docs/PROSPECT_RESEARCH.md and list the top 10."*
3. **Free audit:** for the top stores, run the Free Pharmacy Website Audit. Check their website, medicine availability, public store details, stock updates and mobile use. Note the findings in `notes`.
4. **First message (you send it):** Claude can draft a short, polite WhatsApp or call script. Contact each store once by an ordinary call or message. No bulk messaging, no automated sending, and stop if they say no.
5. **Follow up:** update `status` and `next_contact_date` after each contact. Ask Claude every Monday: *"Which prospects are due for follow-up this week?"*

## Rules

- Never claim government approval, mandatory compliance, or that the FSDA requires this product.
- Respect "not interested". Mark it and don't contact again.
- Keep the list private. Delete rows you no longer need.
