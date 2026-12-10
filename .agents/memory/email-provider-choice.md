---
name: Email provider capability choice
description: Why reminder work targeted Gmail rather than a transactional provider, and when to reconsider.
---

The reminder provider choice was constrained by app-callable integrations, not a standing product requirement to use Gmail. During setup, the Gmail connection was available to application code, while the transactional-email candidates inspected were MCP-only.

**Why:** An agent-only tool connection cannot deliver mail autonomously from the deployed app. Treating it as an application integration would leave a feature that looks connected but cannot actually send.

**How to apply:** For future sender activation or replacement, inspect the current live integration capabilities again; availability can change. Use an app-callable connection and re-evaluate a transactional provider when justified by volume. Do not infer that an MCP listing is sufficient for background delivery, or that the original Gmail choice excludes a better provider later.
