# Product requirements — Xalveriq Pharmacy Solutions

## Problem
Neighbourhood pharmacies get phone calls asking "do you have X?". Most have no website, or a static one that is never updated. Owners already keep stock in billing software that can export CSV/Excel.

## Product
A reusable website + owner dashboard sold by Xalveriq (existing parent brand) to independent pharmacies.

**Public site (per store):** home ("Your neighbourhood pharmacy."), medicine availability search with filters, sorting and pagination, drug licence details, pharmacist details, about, contact, privacy policy, and a no-JavaScript basic view. English and Hindi.

**Owner dashboard:** Overview, Inventory, Add Medicine, Upload Stock, Publication History, Business Information, Drug Licence, Pharmacist, Disclosure Checklist, QR Poster, Reports, Backup and Export, Settings, Logout.

**Roles:** owner (everything), staff (permission-based: inventory edit, import, publish, profile edit, export), developer administrator (the operator, via local CLI scripts).

## Core rules
- Edits and imports change a **private draft** only. The public site changes only when an owner publishes. Every publication is an immutable snapshot, and any older one can be restored.
- Public shows availability status (Available / Limited stock / Out of stock / Ask at counter), never exact quantities. Prices are optional.
- No patient accounts, prescriptions, sales, diagnoses or advice. No fake approvals. Regulatory items are configurable checklist entries that the owner must verify.

## Configurable per store
Business details (EN/HI), hours, services, accent colour, default language, show prices, low-stock threshold, contact links on/off, Xalveriq credit on/off, reminder interval.

## Packages (sales reference)
| Package | Price |
|---|---|
| Starter | ₹1,999 / year |
| Standard | ₹3,999 first year (advance ₹2,400 + balance ₹1,599), renewal ₹2,499 / year |
| Managed | ₹8,999 / year |

## Success criteria for the demo
Search works in both languages; owner can upload a billing export, review, publish, roll back; QR poster prints; mobile layouts are usable at 360 px; all checks recorded in `IMPLEMENTATION_STATUS.md`.
