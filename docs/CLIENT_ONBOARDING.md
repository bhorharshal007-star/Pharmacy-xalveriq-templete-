# Client onboarding

## 1. Provision locally (reusable template workflow)

Shared code lives in this repository. **Each customer gets its own database file**, its own folder under `clients/<slug>/` and its own port for previews, so branding, inventory, users, photos and private notes never share storage with the demo or another customer.

| Step | What to run / do | Result |
|---|---|---|
| 1. Create the customer | `npm run client:create -- --slug city-care-pharmacy --name "City Care Pharmacy" --email owner@citycare.example --city Pune --state Maharashtra --package standard` | Isolated DB `.data/clients/city-care-pharmacy.db` (migrated), store, checklist, reminder settings, owner account with a one-time password printed once |
| 2. Set branding | add `--accent "#0b57d0" --tagline "..." --language en|hi --services "Home delivery;Wheelchair access"` at creation, then the owner adds logo, storefront photo, website title/description, map link and homepage sections in **Dashboard → Business information** | Branding stored only in that customer's DB |
| 3. Import inventory | add `--import their-export.csv --publish yes` (CSV or XLSX), or the owner uses **Upload stock** later | Goes through the same preview → draft → publish pipeline as the dashboard |
| 4. Private preview | `npm run client:serve -- --slug city-care-pharmacy` (port from `--port`, default 8790) | Runs only that customer at `http://127.0.0.1:<port>`; the demo on 8787 is untouched |
| 5. Deployment config | fill a copy of `clients/<slug>/deploy.env.example` **outside Git**, only after written approval | Placeholders only; `APP_MODE=preview` or `production` requires an https `PUBLIC_BASE_URL` |

Files written to `clients/<slug>/`: `client.json` (non-secret metadata, relative DB path, initial-stock summary), `preview.env` (local preview settings, no secrets), `deploy.env.example` (placeholders). Database files stay in the ignored `.data/` folder.

Options: `--slug` (3–48 chars, a–z 0–9 -, must not contain "demo"), `--name`, `--email` (required); `--city`, `--state`, `--phone`, `--package starter|standard|managed`, `--tagline`, `--accent #rrggbb`, `--language en|hi`, `--services "a;b"`, `--fictional yes` (sample store: demo banner, preview-only contact buttons, requires a non-deliverable email such as `@sample.invalid`), `--import <csv|xlsx>`, `--publish yes`, `--port`, `--db <path>`.

The script never deploys, registers a domain or contacts external services. It smoke-tests the public profile and owner login in-process.

### Worked example: second fictional pharmacy (13 Dec 2026)
```powershell
npm run client:create -- --slug green-cross-chemists-sample --name "Green Cross Chemists (Sample)" --email owner@green-cross.sample.invalid --city "Example City" --state Maharashtra --phone "+91 00000 11111" --tagline "A fictional second store used to prove template isolation." --accent "#0b57d0" --services "Home delivery (sample);Wheelchair access (sample)" --fictional yes --import demo-data/second-store-inventory.csv --publish yes --port 8790
npm run client:serve -- --slug green-cross-chemists-sample
```
Result: 12 rows previewed, all valid, confirmed and published; public profile 200, owner login 200. Isolation checked against both running servers: each store's slug and images return 404 on the other server; searching one store's medicines on the other returns 0; the demo DB still had 127 items / 3 users afterwards, the new DB only its own 12 items / 1 user. Screenshots: `docs/testing/screenshots/second-store-home-*.png`.

## 2. Collect from the owner (documents they provide, verified by them)
Business name (EN/HI), address, hours, phone/WhatsApp/email, services, drug licence numbers and validity **as they want them shown**, the registered pharmacist's name/registration (with consent), logo/accent colour, and a billing-software export sample.

## 3. Set up
Owner signs in, changes the password, fills Business information / Drug licence / Pharmacist, and imports stock (save a mapping profile for their billing export). Review the draft, publish, then print the QR poster **after** the real URL is set.

## 4. Ownership, export and exit
The client owns their data. Owners can download inventory/publication/activity CSVs and a full JSON backup from Backup and Export. Operators can take SQLite backups (`npm run db:backup`). On exit, hand over the latest backup and CSVs, then delete the store on request.

## 5. Private preview
Run with `APP_MODE=preview` and an https `PUBLIC_BASE_URL`: the public site then requires a signed-in member and is `noindex`.

## 6. Support limits
Xalveriq maintains the software, the hosting (Managed package) and password resets. The pharmacy is responsible for the accuracy of stock, licence and pharmacist information and for regulatory compliance. Renewal reminders and domain renewal must be confirmed with the client in writing.
