# Xalveriq parent-site integration (prepared, not applied)

The parent Xalveriq website was **not modified** in this project. This is the proposed content for a separate, approved change.

## Route
`/industries/pharmacy`

## Copy
- **Headline:** Your pharmacy, online — with live medicine availability.
- **Sub-headline:** Customers check stock, your licence and your pharmacist before they call. You upload your billing export; nothing goes public until you publish.
- **Points:** English + Hindi · Works with CSV/Excel exports from your billing software · Private draft, one-click publish and rollback · Counter QR poster · Fast on any phone.
- **Disclaimer:** No online sales or prescriptions. Compliance remains the pharmacy's responsibility.

## Pricing block
| Starter | Standard | Managed |
|---|---|---|
| ₹1,999 / year | ₹3,999 first year (₹2,400 advance + ₹1,599 balance), renews at ₹2,499 / year | ₹8,999 / year |
| *Proposed feature split — confirm before publishing:* Website + availability list, self-managed | + setup, import mapping, QR poster, training | + we update stock and details for you, priority support |

## CTAs
**View Working Demo** (demo URL once hosted; until then a screenshot or recording) · **Book a Free Google Meet** · **Request a Website**

## Demo link
The demo must stay labelled "Sharma Medical Store — Demo" with the fictional-data banner, and run in `APP_MODE=demo` or `preview` with `noindex`.

## Links to prepare (do not change the Xalveriq production website in this repository)
| Link on the Xalveriq site | Target | Status |
|---|---|---|
| Public demo | the hosted demo store homepage (`/`) | local only today: http://127.0.0.1:8787 |
| Dashboard demo | `/login` on the demo host, with credentials shared privately during a call — never printed on a public page | local only |
| Service information | Xalveriq's own page describing the pharmacy website service | to be written on the Xalveriq site |
| Pricing / quotation enquiry | Xalveriq's own contact or quotation form | stays on the Xalveriq site; the pharmacy template never shows Xalveriq packages or prices |

The pharmacy site itself shows only the store's identity. Its only Xalveriq references are the optional footer credit ("Developed by Xalveriq", toggled in Business information) and the independent-software disclosure.

## Sales demo flow
Homepage → search → Licence & Pharmacist → owner login → Upload stock (`/samples/sample-inventory.xlsx` or `.csv` from the dashboard's sample link) → preview → save to draft → publish → updated directory → QR poster → show a second customer's branding (`npm run client:serve -- --slug green-cross-chemists-sample`, port 8790).
