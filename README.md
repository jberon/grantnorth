<p align="center">
  <img src="artifacts/municipal-grant-ai/public/brand/grantnorth-social-v1.png" alt="GrantNorth — Find funding. Move your community forward." width="720">
</p>

# GrantNorth

**GrantNorth is a grant-seeker workspace for U.S. cities, towns and counties.** Municipal staff use it to find federal and state funding for real projects, decide what to pursue, prepare applications with AI assistance, and keep track of awards after they arrive. Everything stays in one shared record.

**Try it:** [the live app](https://grant-north.replit.app). Create an account to get started.

![Walkthrough of the live app in a sample town's workspace: the funding overview, a sidewalk and lighting project with its budget and local match, a fit check against federal listings, a saved grant's stages, and an AI-suggested first draft that lists what it couldn't fill in](docs/images/walkthrough.gif)

<sub>An 18-second walkthrough of the live app, captured screen by screen in a sample town's workspace.</sub>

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

## How this was built

I'm an AI product leader, not a software engineer. I made the product calls, and AI coding agents wrote the code.

- **The calls, in my own words.** The agent kept a record of the boundaries I set in [`product-boundaries.md`](.agents/memory/product-boundaries.md). Three of them: "This is grant-seeker software, NOT a platform for municipalities to distribute grants." "The first release should be useful to a municipality without custom development." "I don't want sample data I want this to work for real."
- **Real sources only.** Opportunities come from Grants.gov and official state feeds, and each one links back to its source. [State grant sources](docs/state-grant-sources.md) records what is covered and says plainly that it is not universal state coverage.
- **The checks.** Two written records show how the product was tested: a [readiness audit](docs/readiness-audit.md) and a [full functional verification](docs/functional-verification.md) that walks the project-to-award workflow through the real interface. They list what was tested, what failed and what was fixed.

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

## License

[MIT](LICENSE)
