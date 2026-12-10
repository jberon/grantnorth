---
name: Distinguish the live release from the latest publish attempt
description: Successful deployment metadata and HTTP health do not establish that the newest code was published.
---

Use publishing attempt history to diagnose a reported failure, even when deployment metadata reports a successful build and the public health endpoint responds successfully.

**Why:** The previous release remained live and healthy while a newer publishing attempt failed during server startup. The deployment summary's successful-build flag described the serving release, not that failed attempt.

**How to apply:** Identify the newest relevant attempt, read its build details, and match runtime errors to its time window. Distinguish build success from successful startup, and do not tell the user that new changes are live solely because the existing URL works.
