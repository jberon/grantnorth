# Municipal Grant AI — readiness audit

For the subsequent complete development workflow pass and its corrections, see [Full functional verification](functional-verification.md).

Audit date: 2026-10-09. Scope: the development application, its dependencies, access controls, and real grant workflows. No production records were changed and no new external integration was added. This is not an independent penetration test, compliance certification, or a guarantee that no vulnerabilities remain.

## Confirmed issues addressed

1. **Critical dependency advisory removed.** Updated compatible transitive dependencies: `proxy-addr` to 2.0.8, `brace-expansion` to 5.0.12, `source-map-js` to 1.2.2, and `fast-uri` to 3.1.8. The critical proxy advisory concerns IPv4-mapped IPv6 trust subnets; this app uses a numeric one-hop proxy setting, so an exploitable authentication bypass was not demonstrated. The existing package-release quarantine was retained, not bypassed to install a newly published Express release.
2. **Malformed CSRF tokens fail closed.** A non-ASCII token with the expected character count could previously reach `timingSafeEqual` with the wrong byte length and produce a server error. Tokens now require the expected hexadecimal representation before comparing decoded bytes. Valid tokens still work; malformed ones return 403.
3. **Malformed requests no longer skip the general request limiter.** The API limiter and `no-store` policy now run before body parsing. Invalid/oversized JSON is rejected with a client error and retains rate-limit headers. Unsupported character encodings return 415 rather than a generic server error.
4. **Account changes propagate between open windows.** Other windows hide private views and revalidate the session after successful sign-in, sign-out, recovery, or password changes. The issuing window ignores its own notice, protecting one-time recovery-code acknowledgment. Same-account reauthentication retains unsaved application text in a live tab. Failed mutations and registration do not broadcast a session change.

Award performance dates were also reviewed. They are deliberately required, not nullable. That contract was preserved; new tests cover rejected null/invalid partial edits and persisted valid edits.

## Verification completed

| Check | Result |
| --- | --- |
| Full workspace type checking | Passed |
| Production frontend bundle and API bundle | Passed; existing frontend source-map/chunk-size warnings remain |
| Signed-out access, redirect and malformed-request safeguards | 26 checks passed |
| Local-account security, persistence, migration and recovery | 69 checks passed |
| Full grant workflows, permissions, accounting and storage | 152 checks passed, including a real AI request |
| CSRF regression | 11 checks passed |
| Redirect and draft-safety unit tests | Passed |
| Cross-window notification transport regression | Passed: sender exclusion, deduplication, storage fallback and cleanup |
| Focused authenticated two-window browser journey | Passed |
| Public landing page at 390px | Rendered correctly with no browser errors |

The workflow suite exercised real Grants.gov search/detail/pagination, real private file upload/download and immutable finalization, file-access revocation, project/pipeline/application/award/task/expense/milestone create/edit/delete paths, draft conflicts, CSV validation, matching rules, actual award totals, administrator/member permissions, and cross-municipality denial. AI output remained a review-required suggestion, not an automatic save or submission.

The browser journey used genuine UI registration and sign-in, not an injected session. It verified:

- Sign-out in one window hid another window's private editor without reloading or focusing it; a subsequent application request returned 401.
- A wrong password did not restore access.
- Correct same-account sign-in restored the exact unsaved text automatically; explicit Save followed by reload preserved it.
- Password rotation retained the new recovery-code panel through a completed authentication refresh and focus roundtrip. The other window's authenticated requests continued to work.
- The account/recovery view fit a 390px emulated viewport.

Temporary test accounts, sessions, municipalities and linked records were removed. Test-file access was revoked, with physical cleanup handled by the existing deletion queue and worker. No sample workspace was introduced for ordinary users. Unrelated user records and persistent security rate counters were left intact.

## Security scan disposition

The final dependency scan reported **0 critical, 1 high and 1 moderate** advisory:

| Remaining advisory | Scope and disposition |
| --- | --- |
| High: `braces` 3.0.3, GHSA-vfj7-8cjw-p6xm | Reached only through the unrelated Canvas sandbox's `fast-glob → micromatch` development tooling, not Municipal Grant AI's frontend/API dependency ancestry. No patched `braces` release was available during this audit. Track the upstream fix; do not describe this as resolved. |
| Moderate: `postcss-selector-parser` 6.0.10, GHSA-rj75-hqrm-r3gf | Pinned by the current `@tailwindcss/typography` release. Used for trusted CSS at build time, not parsing incoming municipal requests. A fix exists in major version 7; an unvalidated cross-major override was not introduced. Track an upstream-compatible update. |

The static scan returned two medium warnings. Manual review did not establish the reported vulnerabilities:

- **Cookie/session fixation warning:** the value is a browser-bound CSRF nonce, not the authenticated session ID. Existing validated nonces are not re-issued; `Set-Cookie` uses a newly generated random nonce. The cookie uses the `__Host-` prefix, Secure and HttpOnly.
- **Open redirect warning:** the redirect destination is the fixed, local sign-in route. Its `returnTo` parameter is normalized to a safe local path and URL-encoded. Redirect regressions reject external destinations.

The privacy scan returned no findings. These results are evidence from this review, not a security certification.

## Release limitations and priorities

- **Email delivery:** verification, email-based password reset, and real deadline-reminder delivery are not configured. Recovery currently requires the saved private recovery code. Do not claim emails were sent or queued for a configured provider.
- **Two-step sign-in:** not implemented. Add a tested enrollment, recovery and administrator policy before a broader municipal rollout.
- **Closed-tab/crash recovery:** unsaved text survives reauthentication only while its tab remains open. Persistent, private working-copy recovery still needs implementation without silently replacing the shared saved application.
- **Device/browser coverage:** phone-sized emulation is not real iPhone/Safari testing. Suspended tabs may defer notifications; browsers blocking both notification transports use the existing focus checks. True cross-origin embedded-cookie behavior was not certified.
- **Operations:** this review did not perform a backup-restore exercise, sustained load test, external penetration test, or production monitoring/failure drill.
- **Uploads:** private access and immutable acceptance are verified, but malware scanning is not integrated.
- **Product boundaries:** state opportunities remain manual entry/CSV in this codebase. Eligibility review and submission stay with municipal staff and the funder's official system.

These changes are verified in development. Publishing is a separate, user-controlled action; this audit did not publish the application.
