# Official state grant discovery

## Initial coverage and source evidence

The initial connected state is **California**, chosen for a documented, publicly
accessible, cross-agency dataset with individual notices, stable identifiers,
applicant details and deadlines. No account, API credential, commercial license,
or per-municipality development is needed. This is **not universal state coverage**
and does not establish that every California funding program is represented.

Verified official sources (2026-10-09):

- [California State Library dataset catalog](https://data.ca.gov/dataset/california-grants-portal).
  The catalog describes a daily publication and labels its license **Other (Public Domain)**.
- [Official CKAN dataset metadata](https://publish.data.ca.gov/api/3/action/package_show?id=california-grants-portal).
- [Live DataStore JSON API](https://publish.data.ca.gov/api/3/action/datastore_search?resource_id=111c8c88-21f6-453c-ae2c-b4785a0624f5).
- [Official CSV download](https://publish.data.ca.gov/dataset/e1b1c799-cdd4-4219-af6d-93b79747fffb/resource/111c8c88-21f6-453c-ae2c-b4785a0624f5/download/california-grants-portal-data.csv).
- [California Grants Portal field glossary](https://www.grants.ca.gov/glossary/).
- [Actual municipal notice used for mapping verification](https://www.grants.ca.gov/?p=192603).

The app uses the documented JSON resource, not page scraping. It paginates the
entire export with a stable PortalID sort, validates the envelope and required
fields, checks totals and unique IDs, and rejects partial/changed exports.
Refreshes are bounded to 10,000 source rows, 8 MB per page and 60 seconds overall.
An upstream format change is an explicit failed retrieval, not a successful empty
or partial import.

### Investigated but not connected

- [Minnesota's Find a Grant page](https://mn.gov/grants/find-a-grant) exposes a
  machine-readable directory. Most entries link to agency grant pages, not
  current competitions with application deadlines. Its publication date is not
  an application deadline.
- [Minnesota DHS open grant RFP/RFI page](https://mn.gov/dhs/partners-and-providers/grants-rfps/open-rfps/index.jsp)
  advertises feed links, but those links returned bot-challenge HTML during
  server-side verification. RFIs would also need separation from grant solicitations.
- New York's official public grant listings were investigated, but no dependable
  structured notice feed was verified for this implementation.

These sources are not advertised as connected or silently replaced with examples.
Other states and unsupported agencies continue to use manual entry and CSV.

## What the fields mean

- `state_feed` means **state-agency publication**, not necessarily state-origin
  money. California also administers federal funding; the original funding-origin
  text is retained in each description.
- A notice's `PortalID` is its stable identity. The export row `_id` and the
  department's `GrantID` are not interchangeable with it.
- Loan-only records are excluded. Combined grant/loan notices are included with a
  warning that some funding may be repayable.
- Award ranges use `EstAmounts` (estimated amount **per award**) only. The program
  total `EstAvailFunds` is never substituted. Dependent, variable, unparseable and
  missing award amounts remain unknown.
- Applicant labels, detailed notes and geography are preserved. **Public Agency**
  is a broad category that includes schools and special districts, not confirmation
  that any particular municipality qualifies.
- Matching-funds percentages are retained as source text. They do not populate
  the app's percentage-of-total-project-cost field because the source does not
  establish that calculation basis.
- Missing/ongoing deadlines stay null; unknown source statuses stay `Unknown`.
  Raw deadline wording is displayed so users can verify time and timezone.
  Passed California calendar deadlines are checked in Pacific time. The source's
  timezone-unspecified update timestamp is represented as its date, not invented UTC.

## Retrieval and outages

Opening or refreshing state discovery checks the selected source on demand, at most
once per hour when healthy. The provider itself publishes daily, so this does not
claim instant awareness of amendments.

The separate public-source cache persists last successful retrieval, last attempt,
next allowed attempt and failure state across restarts. Failures retry after five
minutes, with concurrent requests sharing one refresh. A failed refresh may serve
data **under 24 hours old**, explicitly labeled stale with the original retrieval
time. Older or never-retrieved data is not served: the UI says the feed is unavailable,
not that no grants exist. The last successful timestamp remains visible even after
the data expires. Database failures are not disguised as provider outages.

No background process needs to run continuously for discovery. A saved pipeline
snapshot remains available if the source disappears or has an extended outage.
The detail page attempts to resolve the current feed record; an unavailable source
or withdrawn record fails explicitly.

## Workspace isolation and API

- `GET /api/grants/sources`: connected-source coverage and retrieval health.
- `GET /api/grants?source=state_feed&state=CA`: official state notices, with the
  existing keyword, lifecycle and pagination filters.
- Omit `state` to use the authenticated selected municipality's state. An
  unsupported state returns `cacheStatus: unsupported`, no results and no invented
  retrieval timestamp; it is never silently switched to California.
- `source=federal` retains live Grants.gov behavior.
- `source=state` retains **only the selected tenant's** manual/CSV records.
- `GET /api/grants/statefeed-ca-<PortalID>` resolves a read-only official notice.
  Manual update/delete routes cannot alter official feed records.

Every route still requires authenticated membership. The public cache contains no
tenant IDs, saved IDs, manual records or user input. `savedId` is attached only after
an organization-scoped lookup. Pipeline saves, associations and mutations use the
existing mandatory `X-Municipality-Id` selector and tenant-scoped audit transactions.
New manual/CSV entries carry distinct provenance; pre-existing local snapshots
remain compatible and are never relabeled as official feeds.

The state cache table is additive. Apply the normal development schema command
(`pnpm --filter @workspace/db run push`); the existing post-merge setup applies it
on merge. Review production schema changes before publishing.

## Verification

Run from the repository root:

```sh
pnpm run typecheck
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/state-feeds.test.ts
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/state-feeds-live.ts
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/state-feeds-api.ts
```

The deterministic suite uses small, attributed excerpts of actual public records
in `tests/fixtures/california-grants.json`. These are test-only, not runtime data.
It covers mapping, uncertain fields, mixed loan/grant notices, pagination failures,
invalid/captcha responses, request failures, stale expiry, failure backoff, recovery,
retrieval timestamps and rejection of tenant-specific data in the public cache.

The live suite must reach the real official endpoint and independently compare a
returned record. It fails visibly on an outage; it never falls back to fixtures.
The development API suite verifies real-source discovery and tenant boundaries
using isolated temporary workspaces, which it removes in `finally`. Those sessions
test authorization, not the OIDC login protocol; signed-in browser testing uses the
managed test issuer and restores the normal issuer afterward.
