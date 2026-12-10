---
name: Embedded preview verification
description: A first-party screenshot does not exercise the embedded preview's cookie restrictions.
---

Validate the user's embedded-preview requests as well as first-party screenshots when changing session behavior.

**Why:** During verification, first-party screenshots and cookie-jar API tests passed while the embedded browser created a workspace successfully but received unauthorized responses on its following dashboard requests. Browser cookie policy differs between those contexts.

**How to apply:** Check actual browser/workflow request logs after session changes, not only rendered screenshots or manually supplied cookie headers. Keep authentication protections in place; never use an authorization bypass to make a preview appear healthy.

The development preview can expose different cookie attributes than the application sets.

**Why:** Its public response exposed `SameSite=None` for OIDC cookies even though the server explicitly set `SameSite=Lax`; Secure and HttpOnly were preserved. A cookie-header assertion against the proxy alone therefore misdiagnosed the server policy.

**How to apply:** Distinguish server configuration from observed proxy behavior. Do not weaken cookie safeguards to match a development header. Verify the browser roundtrip and frame context separately, and provide an honest first-party-tab path when embedded cookies are unavailable.
