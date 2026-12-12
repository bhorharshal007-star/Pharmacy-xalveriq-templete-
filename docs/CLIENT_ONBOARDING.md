# Client onboarding

## 1. Provision locally
```powershell
npm run client:create -- --slug city-care-pharmacy --name "City Care Pharmacy" --email owner@example.com --city Pune --state Maharashtra --package standard
```
Options: `--slug` (3–48 chars, a–z 0–9 -, must not contain "demo"), `--name`, `--email` (required); `--city`, `--state`, `--phone`, `--package starter|standard|managed`, `--db <path>` (optional).

The script validates input, creates the store, its disclosure checklist and reminder settings, and an owner account with a generated one-time password (printed once, never written to disk). It then smoke-tests the public profile and owner login, and writes non-secret metadata to `clients/<slug>/client.json`. It never deploys or registers a domain.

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
