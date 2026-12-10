---
name: Independent account provider choice
description: Why app-owned accounts and code-based recovery were chosen after the user declined an external auth integration.
---

The user declined the proposed Auth0 connection and explicitly said, "Continue without the integration." App-owned accounts were chosen so removing the Replit-account requirement would not leave municipal users blocked on another provider setup.

**Why:** The user wanted independent sign-in that works now, rather than another integration requirement.

**How to apply:** Keep ordinary sign-in usable without an external identity service. Revisit a managed provider only as an explicit new decision, not as an assumed prerequisite for using the app.

Recovery codes were chosen instead of pretending to send password-reset mail.

**Why:** The user required real functionality and no email-delivery service had been approved or verified for authentication.

**How to apply:** Treat email recovery as a separate delivery/verification decision. Do not replace the working recovery mechanism with a form that claims an email was sent without actual delivery.
