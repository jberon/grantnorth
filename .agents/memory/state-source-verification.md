---
name: State source verification
description: Non-obvious limitations found when evaluating public state grant feeds.
---

Do not equate an official page's “RSS” or “grant feed” label with a usable feed of
individual funding opportunities.

**Why:** During source verification on 2026-10-09, Minnesota's central Find a Grant
feed mostly described agency grant directories. Its publication dates described
directory entries, not application deadlines. The separate DHS RFP/RFI feed
returned bot-challenge HTML despite a successful HTTP response. Treating either
as current grant opportunities would overstate coverage.

**How to apply:** Before adding a state adapter, inspect actual returned records
and verify they describe notices rather than directories, awards already paid,
or requests for information. Check the response body and required semantics, not
just HTTP status. Recheck these sources if their offerings change; do not assume
an advertised feed is usable or permanently unavailable.
