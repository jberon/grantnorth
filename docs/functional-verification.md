# Municipal Grant AI — full functional verification

**Date:** October 9, 2026, Eastern Time (the run crossed UTC midnight).
**Environment:** development, using the configured API, database, private storage and AI service.

## Result

The tested project-to-award lifecycle passed through the actual interface. A dashboard setup-progress defect was found, fixed and rechecked in the same authenticated browser session. No outstanding failure remains in the flows covered below. This is a bounded functional verification, not a guarantee of every browser, edge case or production operating condition.

## Automated checks

| Check | Result |
| --- | --- |
| Workspace TypeScript checks | Passed |
| Web production build | Passed; existing source-map and bundle-size warnings remain |
| API build and managed startup | Passed |
| Signed-out access and malformed-request boundaries | 26 checks passed |
| Preview/session-cookie safeguards | Passed; no anonymous workspace fallback |
| Local-account authentication, persistence, migration and recovery | 69 checks passed |
| Full API workflow after the dashboard fix | 155 checks passed |
| Real AI workflow | Passed before the dashboard-only change; also exercised once through the UI |
| CSRF regression | 11 checks passed |
| Redirect, draft-safety and cross-window notification tests | Passed |
| New Eastern-date boundary regressions | 2 tests passed, covering UTC midnight, winter time and year rollover |
| Live federal source attribution | Passed |

API coverage includes administrator/member permissions, invitation and workspace boundaries, real federal search/detail/pagination, manual state records and CSV validation, draft conflicts, private upload/download/finalization/deletion, financial totals, and project/pipeline/application/task/award/expense/milestone create/edit/delete behavior.

## Authenticated browser coverage

One runtime-unique account and isolated, clearly labeled QA municipality were created through the real UI. Credential validation was not bypassed. The pass verified:

- Public overview, account registration and recovery-code acknowledgement, onboarding and municipal profile persistence.
- Project creation, editing, reload persistence and fit checks against real federal listings.
- A live Grants.gov water-infrastructure search, official source details and saving a real notice to the test project's pipeline. Eligibility warnings remained visible; no match was treated as confirmed eligibility.
- Pipeline assignment, internal dates and notes, application creation, saved/reloaded narrative text, and checklist creation, renaming and completion.
- One real AI suggestion: review-required labeling, no automatic save, explicit apply and explicit Save. Canceling an unsaved-navigation warning retained both the route and text.
- A real private text-file upload, byte-for-byte verified download, and confirmed removal from the application.
- Markdown export containing the saved text and draft warnings; printable HTML with the human-review and not-submitted notices. Native OS printing/PDF creation was not performed.
- Task creation, editing, completion, filtering and reload persistence.
- The internal Submitted confirmation, followed by a **test-only** award, expense and reporting milestone. Nothing was submitted to an agency and no real funding was received.
- Financial persistence: a $12,345.67 test award and an expense edited from $100.25 to $125.50 produced $125.50 spent and $12,220.17 remaining after reload.
- Milestone editing/completion and canceled deletion; setting and clearing the optional award completion date.
- Settings, application/award/pipeline lists, account security and dashboard navigation.
- Desktop tables, working expense/milestone edits at 390px, and a usable navigation drawer at 320px without observed horizontal overflow. These were emulated viewport sizes, not physical iPhone/Safari tests.

## Corrections made

1. **Setup progress after submission or award:** the dashboard had treated “applications currently in preparation” as “has started an application.” Advancing a record made the setup guide reappear. A separate, tenant-scoped total-application count now drives setup, while the preparation metric retains its original meaning. Regression coverage checks empty, preparing, submitted, awarded, closed, other-tenant and deleted states. The targeted browser recheck confirmed the setup panel disappears and the preparation metric correctly remains zero.
2. **Timezone-sensitive verification fixture:** the test suite's UTC “yesterday” could still be the current Eastern day. Fixtures now capture the same Eastern calendar date used by grant status checks. The application did not prematurely close the notice; the test expectation was wrong.
3. **Submission-date explanation:** the confirmation now explains that a missing submission date defaults to the Eastern calendar day and can be edited to match the official receipt. Date-storage behavior was not changed.

A transient development hot-reload/404 message occurred after restarting the services. An explicit reload rendered the corrected dashboard normally, and its authenticated API request returned 200. The captured post-restart API log contained no HTTP 5xx, ERROR or FATAL entries.

## Cleanup and limits

- Automated suites cleaned their own fixtures. The browser account, sessions, municipality and linked records were removed using exact-ID, identity and membership checks. Other workspaces and persistent security rate counters were not changed.
- The browser test file was deleted through the UI before tenant cleanup. Access was revoked and physical cleanup was queued through the existing storage deletion worker; no attached document record remains.
- Password-reset and reminder email delivery remain unconnected, as requested. No email or new integration was used.
- Pending state-discovery and reminder changes were not present in this version and are not covered by this result.
- This pass did not certify physical Safari/iPhone behavior, cross-origin embedded-cookie behavior, native printing, sustained load, backup restoration or production operation. See the separate readiness audit for the existing security and operational limitations.
- This work did not publish the changes or modify production data.
