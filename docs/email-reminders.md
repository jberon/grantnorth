# Email reminders: operation and activation

## Current state

The reminder feature is installed but **live email delivery is disabled**. The user chose to continue without connecting an email service. Deployment tooling initially reported no published deployment. A later check on 2026-10-09 confirmed a successful public **Autoscale** deployment at `https://municipal-grant-ai.replit.app`; that actual URL was retrieved through deployment tooling, not guessed. Reminder-specific production settings were left unchanged. No mailbox connection, production publish, sender activation, or real test email was performed by this reminder task. Recheck deployment metadata before activation because the URL and deployment type can change.

Team & settings exposes the exact readiness blockers. Administrators can select a workspace timezone, and members can save preferences while reminders remain off. Verification and test-send actions fail explicitly when unavailable; they never generate simulated sent history.

## Activate later, with permission

1. Read the current integrations and deployment skills. Confirm the user wants email activated; use the integration connection flow for a designated Gmail sender. No credentials belong in source code or chat. The Gmail connector needs send and metadata-read permissions for its own Sent mailbox; do not use unrelated users' mailboxes.
2. With publishing approval, publish the reminder changes on a **Reserved VM** (always running), not Autoscale, static hosting, or the development preview. The queue persists in PostgreSQL, but a process must be available to wake it. The currently configured Autoscale deployment target has deliberately not been changed.
3. Review/apply the additive reminder schema on production through the normal database publishing workflow. Development schema synchronization is not proof that production has the tables.
4. Retrieve the actual `primaryUrl` using deployment tooling. Set **production-only** configuration through environment tooling:
   - `REMINDER_APP_URL`: that exact published HTTPS origin. No development URL, guessed domain, credentials, or query parameters.
   - `REMINDER_SCHEDULER=reserved-vm`
   - `REMINDER_DELIVERY_ENABLED=true`
   - Existing `SESSION_SECRET` remains required for recipient-verification challenges; never print it.
   The deployed API must run with `NODE_ENV=production`. The worker refuses to start from a development preview.
5. Restart/redeploy with approval, inspect the worker heartbeat and provider errors in Team & settings, and verify the designated sender connection works. The published app must be reachable by its municipal users; account sign-in and current membership are still required for every email deep link.
6. An administrator chooses the IANA workspace timezone. Each recipient signs in themselves and explicitly requests a verification code to their **current account email**. Administrators cannot verify or opt in other people.
7. The recipient enters the 8-digit code within 15 minutes. Verification alone leaves reminders off. Select desired categories/offsets/hour and explicitly save opt-in. Existing free-text task owners must be explicitly assigned to member IDs if task emails are wanted.
8. Get separate explicit approval for **one real test email**, stating the displayed recipient, sender and generic message. Use the test confirmation in Team & settings. Inspect the durable status and provider message ID, and confirm receipt with the authorized recipient. Gmail acceptance alone does not prove inbox delivery. Do not claim this last test has been performed until it actually has.

No step above is authorization to publish or send automatically during an unrelated code task.

## Calendar and recipient semantics

- Timezone is initially unset. It is explicitly chosen by a workspace administrator, not inferred from state, user profile, browser location, server clock, or the funder's notice.
- Each person chooses 1–4 distinct offsets, from 1 through 30 calendar days **before** the recorded date, plus a local send hour. Dates in grant/task/milestone records stay date-only.
- Calendar arithmetic uses the selected IANA timezone. A skipped DST hour shifts forward; a repeated hour uses the earlier occurrence, with a single durable deduplication key.
- The reminder clock is not a deadline clock. Messages state that the actual funder cutoff must be checked in the official notice/reporting instructions.
- The worker plans the next 31 days. Initial opt-in does not send a historical backlog. After an outage it can catch up within the reminder's local calendar day; after that day the queued message expires rather than implying an exact funder cutoff or sending misleading late mail.
- Active saved-grant stages are Identified, Evaluating and Preparing. Submitted, Awarded, Declined and Closed grants do not receive application-deadline reminders.
- Tasks must be Pending and explicitly assigned to that recipient's current member ID. A typed label, even if it matches a member's name/email, cannot authorize mail.
- Reporting milestones and their parent awards must both be incomplete.
- Membership, account email, verification, preferences, source ownership/status/date and clock are re-read at send time. Membership removal clears verification/opt-in and task identity assignments; rejoining never revives consent.
- A changed account email must be verified and explicitly opted in again. Old-address jobs are invalidated.
- Email contains only generic reminder type, recorded date, selected timing and an authenticated deep link. No grant/task titles, municipal profile, notes, private draft text, deliverables or attachments are included.
- Links carry `workspaceId` as a non-secret selector, not an authorization token. Sign-in and membership checks remain mandatory, including when another workspace was selected in the tab.

## Durable queue and failure handling

- Outbox work, timing, attempts, claims, provider acceptance IDs/timestamps and safe errors are stored in PostgreSQL. Individual schedules are not process-memory timers.
- A one-minute wake-up in the explicitly configured Reserved VM reconciles future work and claims due rows with `FOR UPDATE SKIP LOCKED`. Database uniqueness covers municipality, recipient, source kind/ID, due date and lead offset across processes and retries.
- Changing the timezone/hour cannot resend an already attempted/accepted reminder with the same key. Unattempted future jobs are rescheduled. Source completion/deletion, reassignment, opt-out and membership removal cancel pending work transactionally.
- Send-time authorization holds a shared workspace/member/consent guard across the bounded provider call. Relevant source/preference/member mutations take the corresponding workspace write lock. A send already in flight can finish before an opt-out commits; after the opt-out has committed, no further regular send is authorized.
- `sending` is committed **before** calling Gmail. A crashed pre-send preparation can safely retry. A crash after the send boundary, network timeout, malformed success, or ambiguous provider error becomes `uncertain`, never an automatic resend.
- Gmail's send endpoint has no idempotency-key guarantee. A stable RFC Message-ID allows read-only reconciliation against the exact Sent message/recipient in the original sender mailbox. Absence from Sent does **not** prove it is safe to resend.
- Only definite rejections receive bounded exponential retries (up to five attempts), with a separately confirmed manual retry for known failures (up to ten total attempts). Old or no-longer-eligible records cannot be retried. Uncertain or accepted messages never have a resend button.
- Gmail connection and send errors are visible. Provider bodies/credentials are never copied into delivery errors or logs. Missing/stale heartbeat or a failed scheduler is shown as unavailable, not a success.
- `accepted` / “Accepted by Gmail” means provider acceptance, **not** delivery, inbox placement, read receipt, or bounce monitoring. The recorded acceptance time is when acceptance was confirmed; read-back can confirm it later.
- Delivery history is retained independently of source deletion, within its municipality/account. Users see only their own latest 100 records while they remain members. Verification/test request quotas persist across app instances.
- Gmail mailbox quotas apply. For a large deployment, evaluate an approved transactional mail provider rather than presenting Gmail as an unlimited service. Any replacement must preserve the uncertainty/idempotency semantics.

## Verification

Run from the development workspace:

```sh
pnpm run typecheck
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/reminder-calendar.ts
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/reminder-workflows.ts
```

The workflow test creates uniquely named, isolated municipalities/accounts and expiring test sessions, then removes its fixtures. It uses a test-only in-process provider injected directly into the worker, not a mocked success in the application. It exercises all three source categories, timezones, opt-in and verification boundaries, record/membership changes, concurrency, retries, ambiguous responses and crash recovery. It sends **zero real emails**. It does not replace the separately authorized published-app delivery test.
