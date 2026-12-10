---
name: Protected Git metadata
description: An environment-specific limitation on optional Git review commands.
---

Some nominally read-only Git checks can trigger the workspace's protected-index guard. In this environment, both `git diff --check` and the same command with `--no-optional-locks` requested a protected index lock. A file-scoped `git diff` can also hit the guard even when `git diff --stat` succeeds.

**Why:** Optional review checks failed after the application tests had passed. The guard suggested a broad Git-write override; that is unnecessary for verification and should not be treated as permission to change Git metadata.

**How to apply:** If the guard blocks a review command, distinguish that from an application failure. Use file-scoped checks and the normal compiler/test results instead. Do not keep retrying flags or broaden Git-write permissions for optional hygiene checks.
