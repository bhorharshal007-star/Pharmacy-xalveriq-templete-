# Customer provisioning and delivery — use only after a client agrees and pays advance

Claude Code: work in the verified pharmacy repository. Read the master, architecture, implementation status, QA report, deployment and onboarding docs. Do not handle real customer details unless authorised. Never place sensitive credentials in chat, Git, screenshots or reports. Do not purchase a domain, activate paid hosting, publish data, push or deploy without explicit approval. Build a private preview only; do not publicly release until full payment and owner approval are confirmed by the user.

## Commercial checklist (human confirmation)

- Signed/accepted written scope, package and support limits; Standard proposed ₹3,999 total, ₹2,400 advance, ₹1,599 balance, ₹2,499 renewal. Domain/hosting costs and taxes checked at actual checkout; customer-funded, no unauthorised freelancer spend. Record receipts, cancellation/refund terms and domain ownership. Do not treat payment screenshots as proof: user verifies receipt. Domain in customer name with permission. Source-code ownership and data export agreed.
- Confirm applicable current regulatory disclosure requirements with authoritative source before promising compliance. Obtain authorised public details only: store name, logo, address, business phone/hours, licence details, pharmacist details and approved photo, initial spreadsheet, language, domain preference, export format. No patient/prescription/private identity information.

## Technical procedure

1. Create a safe customer config/isolated database using documented provisioning script. Preserve reusable code; no hardcoded data across components. Use customer staging credentials via approved secure method. Do not use demo seeds in production.
2. Configure branding, disclosures, public contact and QR domain, import approved spreadsheet, preview and get owner approval. Show private preview through localhost/controlled access. Verify search, mobile, Hindi/English, login, imports, publish, rollback, exports, profile and QR. Run smoke tests with disposable data; do not leak actual customer info in logs.
3. Document exact hosting and domain options, current allowed commercial use, quota, expected costs, secrets, migrations, backups, recovery, HTTPS, DNS and rollback. Do not promise unlimited hosting. Verify production security and isolation. Show expected release steps and wait for separate user approval before external writes.
4. After user explicitly confirms balance received, approval and authorises deployment, use only the approved deployment environment. Verify actual live domain, SSL, public stock, cache invalidation, QR scan and protected dashboard. Do not claim deployment if not performed. Keep a rollback and export plan.
5. Prepare handover: URL, owner login setup (no plaintext password), first stock import tutorial, approval/publish workflow, printable QR, support and renewal date, responsibilities, data export/backup and escalation. Provide simple Hindi/English instructions. Log known limitations. No compliance guarantee.

If no client has paid yet, do not execute customer-specific setup: return the readiness checklist and leave production untouched.
