---
name: Cross-window account notices
description: Browser-channel sender semantics can interrupt one-time account recovery flows.
---

Treat a browser account-change notice as an instruction to revalidate, not as authentication, and prevent the issuing window from processing its own notice.

**Why:** BroadcastChannel excludes the sending channel object, not every subscriber in the same window. A separate sender and auth subscriber in one window can therefore echo a password change back into its own authentication gate and interrupt the one-time recovery-code acknowledgment. That is especially costly while email recovery is unavailable.

**How to apply:** When replacing or refactoring notification transport, retain window-level sender exclusion or a genuinely shared channel instance. Verify that the issuing window keeps its new recovery code visible through a completed session refresh, while another window hides private content on sign-out and recovers its same-account draft only after server validation. Never put credentials, account identifiers or draft content in notification messages.
