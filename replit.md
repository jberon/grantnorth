# GrantNorth

A multi-tenant municipal workspace for project-based grant discovery, application preparation, and post-award recordkeeping.

## Brand and sharing

The public product name is **GrantNorth** (formerly Municipal Grant AI). The share-cover line is “Find funding. Move your community forward.” Keep the existing artifact/package IDs, routes, account identifiers and browser-storage namespaces stable; a display-name change must not break existing links or sessions.

The static HTML includes Open Graph and large-image Twitter metadata, a versioned 1200×630 PNG cover, and PNG/SVG browser and Apple touch icons. Keep share metadata in the HTML, not only in React effects. The absolute sharing/canonical URLs use the verified published origin `https://municipal-grant-ai.replit.app`; if a new public domain is configured, obtain it through the deployment metadata and update these URLs together. Rebranding does not automatically change the public address. Public brand art must never contain customer records or imply government endorsement.

Editable image sources and rebuild requirements are documented in `artifacts/municipal-grant-ai/brand-source/README.md`. The public app serves finished assets; it does not require ImageMagick or local fonts at runtime. Publish changes before expecting live link previews to change; messaging apps can retain previously fetched previews.

## Using the app

1. Visitors see a public platform overview at `/`, with **Sign in** and **Create account** links. Signed-in users keep their dashboard at `/`; `/welcome` shows the public overview for anyone. Accounts use the app's own email and password—no Replit, Auth0, or other identity-provider account is required. Save the private recovery code shown at registration before continuing. The landing page illustrates the workflow, not customer records; there is no anonymous demo, automatic example dataset, or simulated integration fallback.
2. Create a municipal workspace or accept a single-use invitation from its administrator. Every new workspace starts empty. Sign-in works in the app; an explicit new-tab option is available in embedded previews whose browsers block cookies.
3. Complete the municipal profile and create projects with budgets, funding needs and available match.
4. Search Grants.gov or **State · official feeds** (initial coverage: California Grants Portal). For other states/agencies, enter/import programs under **State · workspace records**. Review the official source and use **Save to pipeline** to associate a project.
5. Assign tasks, prepare editable application sections and checklists, and attach private documents. Save changes before downloading Markdown or opening **Print / Save PDF**; select **Save as PDF** in the browser's print dialog. These are working drafts, not submitted applications. Submission happens in the funder's system.
6. Enter actual award amounts and periods, manual expenses, reporting milestones/deliverables and completion dates.
7. In **Team & settings**, choose a workspace reminder timezone (admin), then save personal reminder categories, lead days and local send hour. Email delivery remains explicitly disabled until a sender and published scheduler are activated. Verification does not imply opt-in.

Admin: profile administration, invitations, membership changes, and deleting projects, manual grants, pipeline records or awards. Members can collaborate on normal grant workflows, tasks, draft sections, documents, expenses and milestones. Removing the last administrator is blocked.

**Account recovery:** **Forgot password?** requires the saved recovery code, not an email link. Each reset consumes that code, changes the password, signs out all sessions, and shows a replacement code to save. **Account security** is available before and after workspace setup; changing a password or replacing a code requires the current password. Email delivery, email verification, and two-factor authentication are not configured. A login email is an identifier, not proof of municipal employment. Losing both password and code requires verified human assistance; there is no automatic email-based account takeover or recovery promise.

**Existing identities:** a still-authenticated older account is directed to **Account security** to set its password while retaining its exact identity, memberships, and records. A signed-out account without a password or recovery code requires verified assistance from the app operator; entering its email into registration must never claim its workspace. Do not delete/recreate identities to migrate them.

## Run and verify

Managed workflows (both bind the supplied `PORT`):
- `artifacts/api-server: API Server` — `pnpm --filter @workspace/api-server run dev`
- `artifacts/municipal-grant-ai: web` — `pnpm --filter @workspace/municipal-grant-ai run dev`

The web app is mounted at `/`; the API is at `/api`. API development bundles before starting, so restart its managed workflow after backend edits.

The API's publishing build first checks the shared libraries and API TypeScript, then bundles. Do not replace this with an unchecked esbuild-only production build: bundling can succeed even with an out-of-scope variable that crashes the server at startup. Keep development rebuilds separate from this publishing gate.

- `pnpm run typecheck` — all packages and artifacts
- `PORT=19384 BASE_PATH=/ pnpm --filter @workspace/municipal-grant-ai run build` — production frontend bundle from a shell; managed builds inject these service settings automatically
- `pnpm --filter @workspace/api-server run build` — production API bundle
- `pnpm --filter @workspace/api-spec run codegen` — regenerate typed hooks, DTOs and validators after contract changes
- `pnpm --filter @workspace/db run push` — synchronize the **development** database; review schema changes before publishing
- `node scripts/verify-foundation.mjs` — signed-out access, safe sign-in redirects, and throttled/non-cacheable malformed-request errors
- `node scripts/verify-preview-session.mjs` — no anonymous fallback and preview cookie safeguards; not a substitute for browser sign-in
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/local-auth.ts` — real registration, password hashing, CSRF, private workspaces, session revocation, recovery-code replay/races, password changes, legacy enrollment, and persistent throttling
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/workflows.ts` — complete workflow/authorization/private-storage tests
- Add `--ai` to the workflow test to exercise the configured paid AI integration.
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/auth-return-path.test.ts` — safe sign-in return paths, including encoded/control-character redirects
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/csrf-security.test.ts` — session-CSRF validation, including equal-character-length non-ASCII tokens
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/grants-gov-mapping.ts` — live official-agency attribution regression
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/state-feeds.test.ts` — real-record state mapping, pagination, outage/expiry/recovery and cache isolation
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/state-feeds-live.ts` — live California API contract and independent source-record comparison; outages fail visibly
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/state-feeds-api.ts` — authenticated state discovery, tenant-scoped saves, unsupported states and manual/CSV provenance
- `pnpm --filter @workspace/scripts exec tsx --test ../artifacts/api-server/tests/grant-deadline.test.ts` — Eastern-time deadline boundaries across UTC midnight, winter time and year rollover
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/municipal-grant-ai/tests/draft-safety.test.ts` — AI append limits and concurrent checklist rename/removal checks
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/municipal-grant-ai/tests/session-events.test.ts` — account-notice sender exclusion, transport deduplication, storage fallback, and listener cleanup
- `pnpm --filter @workspace/scripts exec tsx --test ../artifacts/municipal-grant-ai/tests/sharing.test.ts` — static share metadata, public image URLs, PNG sizes and phone/browser icons
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/reminder-calendar.ts` — calendar/DST, MIME, deduplication and authenticated workspace-link primitives
- `pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/reminder-workflows.ts` — isolated reminder authorization, verification, concurrent dispatch, cancellations, crashes and failure tests; uses an in-process test mail recorder and sends no real email

The verification scripts are development-only. Local-account tests register accounts through the real API and remove their exact fixtures afterward; only the legacy-enrollment case seeds an old session. Broader workflow tests create isolated, expiring sessions directly in the development database and clean up their tenants/users and private files. They exercise authorization, not credential verification. They also verify live federal search/detail/pagination, CSV validation, draft conflicts, cross-tab workspace selectors, private storage, accounting, create/edit/delete, and optional live AI. No test tenant is exposed to ordinary users.

Federal date-only grant status uses the Eastern calendar date; California feed status uses the Pacific calendar date. Fixtures should capture the appropriate source's calendar date once per run; do not derive an “expired yesterday” fixture from the UTC date, because shortly after UTC midnight it is still today in those time zones.

Browser authentication verification must register and sign in through the real email/password UI. Never substitute an injected session, provider test issuer, or development authentication bypass. Generate unique temporary accounts, retain credentials/recovery codes only privately for the test, and clean up the exact test records. Mask recovery codes in screenshots and reports.

Earlier workflow verification covered empty onboarding, live federal discovery, project/pipeline/application creation, real AI suggestions with explicit Save, private upload/download, Markdown and printable exports, two-tab draft conflicts, unsaved-text recovery, award/expense totals, workspace isolation, profile updates, navigation, and 390px layouts. Genuine cross-origin embedded-cookie behavior was not simulated; first-party sign-in and the documented new-tab path are not proof of third-party-cookie support.

The local-account browser journey verified real sign-up, recovery-code acknowledgment, empty municipal onboarding, project persistence across reload/sign-out/recovery, wrong-password errors, password changes and code replacement, 320/390/1280px account layouts, and restoring then saving an unsaved application section after session expiry. Exact fixtures were removed afterward. Registration's lack of a session before acknowledgment is confirmed by the API regression test, not a pre-acknowledgment browser database count. Small password-manager and duplicate-submit refinements after that journey were checked statically.

A later focused browser pass verified cross-window sign-out hides the other window's editor before it is focused, failed sign-in does not unlock it, and same-account sign-in restores the exact unsaved draft without a reload. Saving and reloading preserved that text. The password-change recovery panel stayed visible through a completed auth refresh and a focus roundtrip, and the other window remained usable with the rotated session. Its 390px account layout fit. Temporary accounts, sessions, workspaces and linked records were removed. See `docs/readiness-audit.md` for the audit results, remaining dependency advisories, and release limitations.

The phone-layout browser check covered all seven record views, project filtering, saving grants across viewport changes, expense edit/delete/cancel, and desktop table presentation. Narrow checks used 320, 390 and 430px widths. A focused follow-up verified the corrected 320px award layout and saving from an 844×390 landscape dialog with long names and notes; all isolated test records were removed afterward. These are browser-emulated sizes, not physical-iPhone or Safari certification. A small underlying Discover-page overflow was observed in landscape while its dialog was open; the dialog itself and the tested portrait records fit.

## Services and configuration

Configured in this workspace:
- PostgreSQL via the secret `DATABASE_URL`.
- App-owned accounts stored in PostgreSQL. Passwords use salted, memory-hard scrypt; recovery codes are high-entropy, single-use secrets stored only as hashes. `SESSION_SECRET` protects browser-bound public-auth challenges. Persistent, hashed-key rate counters and bounded hashing concurrency protect account endpoints.
- The server sets secure, HttpOnly, SameSite=Lax session/challenge cookies and a readable session-bound CSRF cookie. Public registration, sign-in, recovery, and sign-out require a browser-bound CSRF challenge; authenticated account and tenant mutations require session CSRF. Local sign-out is POST; old GET links only display confirmation. Legacy demo cookies never authorize requests.
- Optional OpenAI drafting through Replit AI Integrations (`AI_INTEGRATIONS_OPENAI_BASE_URL` and `AI_INTEGRATIONS_OPENAI_API_KEY`, server only). Usage is billed to Replit credits. No key is shipped to the browser.
- Private App Storage (`DEFAULT_OBJECT_STORAGE_BUCKET_ID`, `PRIVATE_OBJECT_DIR`, `PUBLIC_OBJECT_SEARCH_PATHS`). Do not expose a public object route for application documents.

Use workspace Secrets for configuration; do not commit credentials or log tokens. Missing AI/storage configuration disables those features explicitly without blocking manual drafting.

**State coverage:** California Grants Portal is connected through its official public API. Other states and unsupported agencies use manual entry/CSV; there is no universal state coverage. [Source links, selection rationale and mapping limits](docs/state-grant-sources.md).

**Not integrated:** municipal finance systems, federal submission portals, malware scanning, government affiliation verification, or government security certifications. Spending is entered manually. Administrators should invite only authorized staff and follow their municipality's data-handling policies.

## Data integrity and operational boundaries

- Every tenant operation requires a real authenticated membership. Legacy demo municipalities remain inaccessible; they are neither relabeled as real nor automatically deleted.
- Browser requests carry the selected municipality in `X-Municipality-Id`; all tenant mutations require this explicit selector. Downloads/exports accept a membership-checked `workspaceId` query selector. An invalid explicit selector fails rather than silently choosing a different tenant. The cookie is only an initial selection hint.
- Selection is per-tab, with separate query caches for each identity and municipality. Keep that isolation: clearing a shared cache alone cannot prevent a late response from repopulating it after a switch.
- Public federal results come from POST `https://api.grants.gov/v1/api/search2` and POST `https://api.grants.gov/v1/api/fetchOpportunity`. Search pages use `startRecordNum` and `rows`. Details and search results are normalized separately; search does not invent absent award amounts.
- Federal search is cached for 10 minutes and details for 15. If the provider fails, cached data under 24 hours old may be served with an explicit stale warning and its original retrieval timestamp; otherwise the error is surfaced. Source update dates and retrieval dates are distinct.
- Official state feeds refresh on demand at most hourly, retry failures after five minutes, and serve failed-source cached results only while under 24 hours old. Last-success/last-attempt history persists even after results expire. Public source caches never contain tenant-owned saved IDs or manual/CSV records; saved IDs are attached through organization-scoped lookups.
- Matching examines up to nine federal keyword results plus the municipality's own local records. It is an exploratory, explainable shortlist, not a comprehensive search or an eligibility decision. Unknown notice conditions cap scores; explicit conflicts are shown. Manual match percentages mean a percentage of total eligible project cost; leave them blank if that basis is not known.
- Application checklists and sections are preparation aids, not copies of all official agency forms or requirements. Unverified facts stay missing. AI only receives selected provided facts and notice text, returns a review-required suggestion with source links, and never auto-saves or submits it.
- AI limits are persistent: 20 requests per municipality and 100 app-wide daily, reset at midnight UTC. Failed provider attempts count toward limits to prevent retry abuse. There is also a one-request-per-municipality in-process concurrency guard.
- Uploads: 10 MB/file, 30 files/application, approved document/image formats only. The server checks declared size/type and extension, but this is not a malware scanner. A completed upload is copied from its temporary signed-upload location to an immutable private location; reusing an unexpired PUT URL cannot replace an accepted document.
- File deletion revokes database-backed access immediately and queues physical deletion in a transactional outbox with retries. Unfinished upload intents expire after 18 minutes; their temporary objects are queued for deletion after 20 minutes. The worker resumes on API startup and runs every minute while the process is active.
- Scheduled cleanup removes expired authentication sessions and account-rate counters, invitations, old provider caches, old AI quota records, and abandoned private-upload intents. There is no demo seeding or automatic demo-tenant deletion.
- Financial records store decimal amounts; actual awards are entered explicitly, never inferred from advertised maxima. Overspending remains visible rather than silently capped.
- Important changes are audited transactionally within the municipality. HTTP logs omit bodies, query strings, session cookies and credentials. Audit events are application history, not a certified immutable compliance ledger.
- Draft edits use explicit Save/Discard and revision-checked, row-locked writes. A stale draft save returns a conflict instead of overwriting newer text. The editor retains local sections, compares them with the saved version, allows a local working-copy download, and requires an explicit decision before replacement. This is conflict protection, not real-time co-editing.
- Navigation/reload warns about unsaved draft/checklist text. Session expiry keeps the existing editor in memory; sign in with the same account directly on its recovery screen, or use a new tab and then check the session without reloading. Unsaved text is not persisted to browser storage and does not survive closing the tab.
- Successful sign-in, sign-out, recovery and password changes notify other same-origin windows to hide protected views and recheck the server. Messages contain only random event markers, never credentials or records. BroadcastChannel has an ephemeral storage-event fallback; suspended windows, other devices and browsers blocking both transports still rely on focus/visibility checks and server-side enforcement.
- Password-session credential versions are checked against the database on every request; password reset revokes all sessions and password change rotates the current one while revoking others. Existing legacy sessions retain their original provider verification only until local-password enrollment; no new sign-in sends a user to that provider. A legacy provider outage does not block local password sign-in or sign-out.

## Code map


### Email reminder activation

See [the reminder operations guide](docs/email-reminders.md). The Gmail connector adapter is implemented, but no sender connection, live reminder activation, or real test delivery was approved/configured during this work. Deployment tooling subsequently confirmed a public Autoscale deployment and returned its actual URL; reminder-specific production configuration was left unchanged. Reminder settings must continue to show this honestly; do not replace the missing connection with a mock sender.

Regular delivery uses PostgreSQL scheduling/outbox records and an explicitly activated **Reserved VM** worker. The existing Autoscale deployment configuration is unchanged; do not activate the worker there or claim preview timers provide durable execution. Completing the feature code is not permission to publish, connect a mailbox, opt in recipients, or send a real test.

Task email recipients come from an explicit, current member-ID assignment, never a typed owner label. Saved-grant and reporting categories cover the chosen municipality; personal opt-in and verified account email are still required. Reminder messages contain only generic type/date/sign-in links, not titles, draft text, notes, deliverables or attachments.

- `artifacts/municipal-grant-ai/src` — React/TypeScript/Tailwind UI, navy/teal theme, responsive sidebar, generated query hooks
- `artifacts/api-server/src/routes` — Express 5 routes
- `artifacts/api-server/src/lib` — identity/tenant guards, provider adapter, matching, document storage and scheduled maintenance
- `lib/db/src/schema` — PostgreSQL/Drizzle schema
- `lib/api-spec/openapi.yaml` — API contract source of truth
- `lib/api-client-react` / `lib/api-zod` — generated client and validators; regenerate rather than hand-edit generated files
- `lib/replit-auth-web` — shared app-owned browser auth helpers (historical package name retained to avoid an unrelated rename)
- `lib/integrations-openai-ai-server` — server-only AI client

Use Replit's checkpoints for recovery instead of destructive manual resets. Keep future changes scoped and verified against authenticated, empty-by-default workspaces.
