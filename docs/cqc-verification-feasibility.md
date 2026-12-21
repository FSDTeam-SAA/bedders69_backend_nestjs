# CQC verification: feasibility review

Requirement: *"Review CQC verification feasibility."*

## What is built now

| Part | Status |
|---|---|
| Sign-up option renamed to **CQC Registered Company** | Done |
| **Organization type**: Care Company / Care Home / Nursing Home (`organizationType`) | Done: stored, shown, filterable (`?organizationType=`) |
| **CQC registration number** (`cqcRegistrationNumber`) collected at sign-up and editable on the profile | Done |
| Format check: `1-` followed by 6–12 digits, checked in the browser and on the API | Done |
| Clickable number on the public profile, list card and admin user details, opening the official CQC register | Done |
| Automatic check against CQC data | **Not built**: see below |

The format check only proves the number *looks* like a CQC ID. It does not prove
that the number exists, or that it belongs to the company that typed it. Until
automatic verification exists, an admin should click the number (admin →
User Management → View) and compare the CQC page with the profile **before approving**.

### Link target

CQC provider IDs and location IDs have the same shape (`1-…`) and cannot be told
apart reliably, while `cqc.org.uk/provider/<id>` and `/location/<id>` only work
for their own kind. Links therefore go to the CQC search page,
`https://www.cqc.org.uk/search/all?query=<id>`, which finds either kind. Checked:
that URL returns HTTP 200.

## Can verification be automated? Yes, with a CQC API key

CQC publishes its register through the **CQC Syndication API**, documented on the
CQC Developer Portal: https://api-portal.service.cqc.org.uk/

What we could confirm (December 2026):

- The portal is live, and the Syndication API product needs a **subscription key**.
  Keys appear on your portal profile after you sign up.
- Calling the API without a key is refused. We tried
  `api.service.cqc.org.uk/public/v1/providers/<id>` and got a 502/403 response.
- The documentation pages are rendered with JavaScript, so we could **not**
  confirm the exact endpoint paths, the header name, the field names or pricing.
  The API has historically been free. Confirm this when you register.

### Proposed flow (once a key is available)

1. Add `CQC_API_KEY` to the backend `.env`.
2. On sign-up and on profile save, look up the number with the CQC provider
   lookup, falling back to the location lookup.
3. Compare the CQC record with the profile:
   - **Registration status** must be "Registered".
   - **Name** must match `companyName`, with a fuzzy, case-insensitive comparison.
   - **Postcode** must match `postCode`, as an outward code at minimum.
4. Store the result on the company: `cqcVerified`, `cqcVerifiedAt`,
   `cqcRegisteredName`, `cqcRating` (copied from CQC instead of typed by the
   company), and `cqcLastCheckedAt`.
5. Show a **"CQC Verified"** badge only when `cqcVerified` is true. Today the badge
   says **"CQC Registered · number"**, which states what the company claimed
   and links to the source.
6. Run a nightly job that re-checks every company, so de-registrations and rating
   changes are picked up.
7. Admin approvals: approve automatically when everything matches, and send any
   mismatch to manual review with the CQC data shown side by side.

**Effort:** about 1–2 days once a key and the real API docs are available.

**Risks:**
- Rate limits.
- CQC API outages: the check should then fall back to "unverified" and must not block sign-up.
- Companies whose trading name differs from their registered name, so a name mismatch should go to an admin rather than cause a rejection.

## Next step for the client

Register on https://api-portal.service.cqc.org.uk/signup, subscribe to the
Syndication API, and give us the subscription key. The verification described
above can then be built.
