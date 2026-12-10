<p align="center">
  <img src="artifacts/municipal-grant-ai/public/brand/grantnorth-social-v1.png" alt="GrantNorth — Find funding. Move your community forward." width="720">
</p>

# GrantNorth

**GrantNorth is a grant-seeker workspace for U.S. cities, towns and counties.** Municipal staff use it to find federal and state funding for real projects, decide what to pursue, prepare applications with AI assistance, and keep track of awards after they arrive. Everything stays in one shared record.

![GrantNorth homepage](docs/screenshots/homepage.jpg)

## What it does

| Step | What your team does in GrantNorth |
| --- | --- |
| **1. Describe the project** | Record each capital or program project with its budget, funding gap and available local match. |
| **2. Discover funding** | Search live federal opportunities from Grants.gov and official state feeds. California is supported first. Add programs from other states or agencies as workspace records. |
| **3. Review the match** | Compare an opportunity with the project, then read the official source before deciding. |
| **4. Run the pipeline** | Save opportunities to a shared pipeline, set stages and deadlines, and assign tasks to teammates. |
| **5. Draft and review** | Write application sections with AI assistance, track checklists and attach private documents. Export drafts as Markdown or PDF. |
| **6. Manage the award** | Record award amounts and periods, expenses, reporting milestones and deliverables. |

Final submission happens in the funding agency's own system. GrantNorth prepares and organizes the work; it does not submit applications.

### Built for real municipal work

- **Private workspaces.** Each municipality has its own workspace, and staff join by invitation. Administrators manage members, roles and deletions.
- **Real data only.** New workspaces start empty, with no sample records or simulated integrations. Opportunities link back to their official sources.
- **Independent accounts.** Staff sign in with an email address and password. A private recovery code resets a forgotten password, and each reset signs out all sessions.
- **Works on phones.** Wide tables become cards on small screens, and the full workflow is available on iPhone and desktop.

## Technology

- **Frontend:** React, Vite, Tailwind CSS, TanStack Query and Wouter
- **Backend:** Node.js and Express 5
- **Database:** PostgreSQL with Drizzle ORM
- **API contract:** an OpenAPI specification that generates typed client hooks and Zod validators
- **AI drafting:** an OpenAI-compatible API

## Project layout

```
artifacts/
  municipal-grant-ai/   Web app (public homepage and signed-in workspace)
  api-server/           REST API served under /api
lib/
  api-spec/             OpenAPI specification and code generation
  api-client-react/     Generated React Query hooks
  api-zod/              Generated request and response validators
  db/                   Drizzle schema and database client
docs/                   Design notes, data sources and verification records
scripts/                Verification scripts
```

## Running locally

Requirements: Node.js 24, pnpm 10 and a PostgreSQL database.

```bash
pnpm install
pnpm --filter @workspace/db run push          # create the database tables
pnpm --filter @workspace/api-server run dev   # API
pnpm --filter @workspace/municipal-grant-ai run dev   # web app
```

Both services read `PORT` from the environment. The web app also reads `BASE_PATH` (use `/`).

### Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `SESSION_SECRET` | Secret used to sign sessions |
| `AI_INTEGRATIONS_OPENAI_BASE_URL`, `AI_INTEGRATIONS_OPENAI_API_KEY` | OpenAI-compatible endpoint for AI drafting |
| `PRIVATE_OBJECT_DIR`, `PUBLIC_OBJECT_SEARCH_PATHS` | Object storage locations for uploaded documents |

Deadline reminder emails are off by default and remain disabled until an email sender and a scheduler are configured.

## Checks

```bash
pnpm run typecheck
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/workflows.ts
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/tests/local-auth.ts
```

The `artifacts/api-server/tests` and `artifacts/municipal-grant-ai/tests` folders contain additional tests for authentication, grant-source mapping, deadlines, reminders and sharing metadata.
