---
name: Workflow reconciliation and leftover servers
description: A failed workflow status does not prove its service port is free.
---

After merged updates reconcile the managed workflows, an older development server can survive while the new managed run is marked failed because the port is occupied.

**Why:** The web workflow reported failure, but an earlier Vite process for the same artifact still owned its port. Restarting without identifying that process would repeat the conflict.

**How to apply:** Inspect the failed run's output and verify the exact command and working directory of any leftover listener. Stop only a confirmed stale process, then restart the existing managed workflow. Do not change ports, create duplicate workflows, or kill all Node processes to work around it.
