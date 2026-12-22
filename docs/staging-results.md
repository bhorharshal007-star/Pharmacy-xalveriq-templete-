# Xalveriq Pharmacy Discovery • staging handover

Tested 22 December 2026. Status is verified staging with a temporary D1 photo fallback. Production remains on the existing disconnected demos. No production migration, domain cutover or paid service activation occurred.

- [Owner preview](https://xalveriq-pharmacy-portal-naye5f69w.vercel.app/login)
- [Sharma preview](https://xalveriq-pharmacy-demo-by4l45uit-bhorharshal007-stars-projects.vercel.app/p/sharma-medical-store-demo/)
- [Shared Worker health](https://pharmacy-staging.xalveriq-pharmacy.workers.dev/api/health)
- [Branch](https://github.com/bhorharshal007-star/Pharmacy-xalveriq-templete-/tree/feature/pharmacy-live-sync) from 62a5875
- [Changes](https://github.com/bhorharshal007-star/Pharmacy-xalveriq-templete-/compare/main...feature/pharmacy-live-sync)

Use the Vercel account with access to these projects. Both previews retain deployment protection. Temporary Vercel sharing links were created for QA and kept out of the repository. The API exposes fictional published information without sign-in. Do not use patient, client or real licence data.

## How to try it

Use the separate private owner invitation on this computer. Sign in to Vercel first, then choose a unique pharmacy password. Use the fictional account named in the invitation. Open View My Website, search for an available medicine and keep that tab open. In the portal change its quantity to zero. Select Save & review, check all pending changes and confirm. The open page checks its version when visible. Refresh for an immediate read.

To test a photo, use Pharmacist details and select a small authorized image. Verify the private thumbnail, open Publication history, expand the website preview, check the photo and publish. Open the pharmacist section on the website. Uploaded media in this staging environment is stored in D1. Hosted R2 needs separate activation and verification before production.

## Executed checks

|Case|Observed result|
|---|---|
|1. Zero quantity|Two independent Edge browser contexts on different Vercel previews. Desktop owner used the inventory form and publication confirmation. The open 390 px store page changed from Available to Out of stock without reload. Three hosted runs measured 11.273, 14.179 and 9.099 seconds from UI success to visible status. These observations do not establish a guarantee.|
|2. New medicine|Portal session submitted a uniquely named fixture via API. Public search returned zero before approval. The owner published in the UI and search showed the new medicine.|
|3. Composition and manufacturer|Updated both in the owner form. The open results row changed after publication. The public JSON omitted exact quantity, purchase price and internal notes. A stale item edit returned 409.|
|4. Pharmacist photo|The pharmacist editor uploaded the sample logo as an image fixture. Public fetch before approval returned 404. After approval the licence page loaded and decoded the new image ID. Old photo failed after rollback. Passed with hosted D1 BLOBs and local Wrangler R2. No hosted R2 test.|
|5. Contact and hours|Portal API changed a fictional phone and hours. Both appeared on the mobile contact page after approval.|
|6. XLSX|Submitted a real workbook through the signed-in portal API. One negative row was flagged. Confirm was refused, a corrected two-row workbook merged and published, a repeated confirmation returned 409 and both names were searchable. CSV mapping, duplicates and replace confirmation also ran in local tests.|
|7. Two pharmacies|Separate fictional owner logins resolved to different stores. Reading a Sharma item with the other account returned 404 on hosted staging. Local tests also covered edits, access to imports and brand assets.|
|8. Staff|Hosted staff login succeeded and POST publications returned 403. Local browser checks also hid publish and protected exports.|
|9. Persistence|After new Vercel deployments and Worker upload against the same D1, the storefront still served version 7 with 127 items. The new browser session found the previously added fixture by search.|
|10. Rollback|Restoring a previously approved version produced a new version. The browser showed Available again and the replaced photo became inaccessible.|
|Additional|A new owner set a password using a one-time grant, signed in on hosted staging and the website link matched the tenant slug. Local tests rejected grant replay and expired sessions. Browser tests injected a catalogue 503 and verified retry. Mobile and desktop checks ran at 360, 390, 768, 1024 and 1440 px. No real provider logins were tested.|

Final state after test cleanup is publication 18 with 126 active items and no pending changes. Nine test items were archived. Prior snapshots remain for testing history. No fabricated verification timestamp was inserted. Staging is shared across preview builds. Unapproved stores are hidden.

Automated checks included 87 passing Vitest cases in 14 files, 17 passing Edge Playwright tests, production Vite build, TypeScript checks, ESLint, local D1 migrations, local R2 object writes, Wrangler staging dry run and an npm runtime dependency audit reporting zero findings. The npm audit is not a security certification. The hosted tests combine browser UI with API calls in those same sessions. Trace files, credentials, data exports and authenticated browser state must stay outside Git.

## Release limits

- R2 was still disabled at final account inspection. Do not use the staging D1 fallback for production. No private licence document upload, gallery beyond two slots or automated old-object cleanup is provided. Backups and a separate restore drill remain operational work.
- Vercel preview authentication and pharmacy authentication are separate. Use verified manual delivery of invitations. No outbound mail, production SMS, OAuth setup, Turnstile, background reminders or provider billing was enabled. Stock due dates are computed on read. The interval does not automatically verify stock.
- Hospital support uses the shared pharmacy layout and policy type. Custom domains, a full hospital site, multi-counter management and broader external integrations are outside this release. Administration is limited to explicitly assigned pharmacies. Suspension here is account level. New owner accounts require an unused email. Operator assistance must be authorized before granting membership.
- Profile review is a structured preview of details and images plus a bounded inventory comparison. It is not a complete rendering of the unpublished store. Licence review is by an authorized publisher. There is no separate regulator verification or independent second approver. Revision checks cover publication, regular medicine edits and profile form updates. Concurrent specialist record forms and uploads still require care.
- File correction happens in the source workbook and requires re-upload. No prior private quantity snapshots are restored by a public rollback. Catalogue changes scan the tenant snapshot and copy active items on publish. Free-plan CPU, read/write quotas and heavy concurrent use were not load-tested. New UI text is partly English only.
- Before launch, complete R2 staging, review operator access and retention, create production-only resources, verify a real account privately, rehearse backup restoration and obtain explicit approval. The live Vercel production domains have not been connected to this Worker.
