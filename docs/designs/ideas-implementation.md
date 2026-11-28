# Goal Tracker Ideas implementation guide

## Contract

1. Add `Idea` and `IdeaUpdate` in `apps/api/prisma/schema.prisma` and create an additive PostgreSQL migration. An idea owns its immutable input, derived and editable title, optional project and proposed goal, next step, status, creation request ID, and timestamps. Store the optional committed task link with ON DELETE SET NULL. Keep COMMITTED state across task deletion. Include indexes for owner plus list ordering and idea plus update ordering.
2. Mount authenticated `/api/ideas` routes. Get the owner through `ensureUser` and use it on every record lookup. Validate length limits and UUIDs, bounded search and history, strict calendar dates, and plain HTTP or HTTPS source links. Escape or treat all stored text as data. Derive web versus agent from the signed client identity. Optional reported sources supplement that attribution.
3. Use the endpoint contract below. Errors use existing API conventions. An unknown or foreign ID returns 404. Invalid input returns 400. Stale review and disallowed transitions return 409. An unavailable candidate goal must be replaced with an owned goal or No goal before commit.

| Endpoint | Input and behavior |
| --- | --- |
| POST /api/ideas | Original text and request UUID. Same request ID and text returns the existing record for that owner. Different text on the same ID conflicts. |
| GET /api/ideas | Optional q, status and page. Search title, original text and project case-insensitively. Order by updated time and ID. The list is bounded. |
| GET /api/ideas/:id | Owner-scoped detail and newest updates, with bounded history pagination. |
| PATCH /api/ideas/:id | Web review changes for title, project, next step, candidate goal or precommit status. Use the observed revision for stale detection. |
| POST /api/ideas/:id/updates | Body, optional source URL and next step, and request UUID. Atomically append and update the current next step if present. Return the original event on identical replay. |
| POST /api/ideas/:id/commit | Explicit title, nullable goal ID and date, and observed revision. A committed idea returns its original task ID if that task still exists. The first successful commit wins. |

## Transaction and authentication

- Use a conditional owner-scoped row update and an incrementing revision for review, append, and commit to serialize transitions on the idea. Conditional claim for commit includes the reviewed revision and Inbox or Later. Check COMMITTED before rejecting a replay for a stale revision. Return the winning result after a competing claim. A later request may receive 409 if another operation changed the still-uncommitted idea.
- Run commit at Read Committed. Create the task and optional GoalTask, call the existing progress service, record the committed task linkage and add a commitment event in the same transaction. The progress service locks goal rows before counting. That lets concurrent ideas for the same goal see the committed task set and keeps the new flow consistent with existing task writes. Validate the goal by owner in that transaction. Use the shared date-only parser. Task deletion clears only the task pointer. A failed transaction leaves the idea eligible for a deliberate retry.
- Insert/update request IDs are unique by owner or idea as appropriate. Use an owner-scoped row lock for appends. Return an identical replay before changing revision, timestamp, or next step. Conflicting request ID reuse returns a generic 409. If two updates include next steps, the last serialized update is current and both remain in history.
- Use `read:ideas` and `write:ideas` for scoped agent calls. Reuse legacy compatibility for trusted clients for read/capture/append. Review and commit require the exact configured web client JWT identity, via `AUTH0_WEB_CLIENT_ID` or its existing web fallback. Commit checks idea and task write permissions using the existing scope middleware. The web client keeps its current OIDC scope behavior. Opt-in agent scopes through `AUTH0_SCOPES` after creating permissions and granting them in Auth0. Reauthenticate affected clients.

## App and client sequence

1. Add protected Ideas list and detail routes. Place Ideas in TopNavBar and leave BottomNav's task action in place. Put the required input before filters. Use a stable request ID for an identical retry. Use the existing authenticated fetch wrapper. Inline status, error messages and focus make save, retry and commit discoverable at phone widths.
2. Show a distinct review form and commitment form. Prefill the proposed goal and an actionable title. Show No goal and Unscheduled explicitly. Query goal choices with `allDates=true&status=all` so goals from past years are available. On stale revision, reload the current record while preserving deliberate form edits and ask the user to check their choices. Refresh the task and goal contexts on commitment. Label the action View tasks. Show Task deleted when the committed pointer is null.
3. Register `capture_idea`, `search_ideas`, `get_idea`, and `add_idea_update` via the existing stdio server and API client. Return stable IDs and useful errors, enforce `GOAL_TRACKER_ALLOW_WRITES=true` through the existing write check, and make replay keys explicit. Serialize user text as structured data and give the skill instructions for handling it.
4. Store the shareable `SKILL.md` alongside the code. Document explicit capture, ambiguous match handling, evidence links, replay IDs, and how to resume an idea from a fresh session.

## Verification and rollout

- Run migration on disposable PostgreSQL and verify preexisting goal and task queries continue to work. Test concurrent commits of one idea and different ideas for one goal, replay after deletion, wrong owner and role, invalid dates, dropped state, competing updates, and goal progress before and after commit.
- Exercise API, web and MCP builds and their tests. Check a clean single-phone-width workflow and MCP registration with synthetic credentials or mocks. Production verification requires authorized deployment, Auth0 scope registration, and a phone able to reach the existing service.
- Deploy the additive migration with the API before releasing web and MCP clients. A code rollback can leave the additive tables in place. Preserve captured data and existing Auth0 configuration during rollback.

## Enable agent access

1. Add `read:ideas` and `write:ideas` to the Goal Tracker API in Auth0. Grant only the desired scopes to the authorized MCP user and client. Keep the web client ID configured independently of the MCP client ID.
2. In the MCP environment, append the new grants to the current scope list through `AUTH0_SCOPES`. The existing CLI otherwise keeps its previous scope defaults. For read-only idea access include `read:ideas` alone. For capture and append include `write:ideas` and enable `GOAL_TRACKER_ALLOW_WRITES=true`.
3. After changing scopes, run `pnpm mcp:login --profile production` with the same profile and scope configuration the MCP host will use. Rebuild with `pnpm --filter @goal-tracker/mcp build`, then restart the MCP host. A client must be able to reach the existing private API network.
4. Install [the shareable skill](../../skills/goal-tracker-ideas/SKILL.md) in the client's skills directory or copy its workflow instructions into a compatible client. A skill alone does not provide an MCP connection or permissions.

## Local acceptance

Point `DATABASE_URL` at a disposable PostgreSQL database. Apply migrations with `pnpm --filter api exec prisma migrate deploy`, then set `RUN_IDEA_DB_TESTS=true` for `pnpm --filter api test --runInBand`. GitHub CI runs these checks using a PostgreSQL service. For a browser smoke test, use a signed-in web client with the same configured web client identity or stub authentication and idea responses in a local browser harness.
