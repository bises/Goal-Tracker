# Goal Tracker Ideas plan review

| Perspective | Critique | Resolution |
| --- | --- | --- |
| Product owner | A dropped idea, an unscheduled task, and a deleted committed task need distinct behavior. Search must recover parked ideas. | Defined reversible precommit states, terminal commitment, search across states by default, and the phone and cross-session pilot. |
| Architect | A missing MCP tool cannot enforce app-only commit. Retries and deleted task pointers can duplicate work. | Added signed web-client authorization, owner and scope checks, transaction boundaries, stable request IDs, revision checks and terminal status. |
| UI designer | The mobile bottom bar is already dense. The existing Tasks page has no task deep link. | Placed Ideas in the header, preserved the task shortcut, and labeled the destination View tasks. Added explicit no-goal and unscheduled defaults plus keyboard and feedback checks. |
| Staff engineer | Independent commits can race when they recalculate one goal. Mock-only tests cannot establish transaction behavior. | Verified that the existing goal lock serializes recalculation and added real PostgreSQL acceptance checks. |
| Implementing engineer | Missing date and goal values are ambiguous and stale clients can overwrite newer notes. Auth0 scope changes could prevent existing clients from signing in. | Added an explicit payload, shared calendar parsing, revision-conflict handling, append-only updates and opt-in agent scope provisioning. |

## Architect re-review

The architect approved implementation after specifying replay without revision, timestamp or next-step mutation, generic 409 errors for conflicting replay keys, and a consistent View tasks action. The guide also identifies the existing MCP write opt-in by name.

During PostgreSQL verification, the existing progress service's goal row lock was confirmed on the current base. The architect rechecked the use of this lock with Read Committed and an atomic idea claim. A simultaneous same-goal write test verifies the final progress total.

## Implementation review

Reviewers found that reloading a stale form could keep the old revision, that phone-width errors could appear above the viewport, and that the goal picker and search filters missed valid choices. The follow-up preserves intentional drafts through reload, moves focus to mutation feedback, includes past-year goals in the picker, and retains explicitly selected search statuses.
