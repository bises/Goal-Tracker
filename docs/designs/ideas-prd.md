# Goal Tracker Ideas PRD

## Problem and audience

Bishesh has ideas while away from his desk and while working across projects and agent sessions. Capturing a thought should take seconds. Returning to it should reveal the last decision and next step without reconstructing a chat. Today, unscheduled tasks are visible in the Planner, and goal-linked tasks can change progress even without a date.

## Release outcomes

- A signed-in user with a working connection can save a real idea from a phone in roughly ten seconds. The only required input is the idea itself.
- A second session with the same account can find an idea by its title or original wording and read its latest update, next step, and history.
- An idea stays out of the task list, planner, and goal progress until a deliberate commit. Choosing a possible goal while reviewing does not change progress.
- Commit creates one task per idea even if the request repeats. A goal and date are optional. A committed task without a date appears under Unscheduled.

## User journey

1. Open Ideas from navigation or a direct mobile bookmark. Enter a thought and save. The original text is preserved. The inbox immediately provides a link to the record.
2. Browse the inbox or search across ideas. Optionally add a project label, possible goal, and next step. Park an idea for later or drop it. A dropped idea stays searchable and can be restored.
3. In a different agent session, ask to resume an idea. The agent finds it, reports the last meaningful update and next step, and can append a new dated update with a source when available.
4. Select Commit in the app. Confirm the task title, goal, and timing. View the resulting task title and preserved idea history, or use View tasks to go to the Tasks page.

## Scope and requirements

| Surface | V1 requirements |
| --- | --- |
| Capture | One required text input, an Inbox default, stable URL, clear save confirmation, and draft retained after a failed request. |
| Review | Search by wording or project, filter by status, and edit title, project, possible goal, or next step. Optional project is a label and does not require a project registry. |
| Lifecycle | Inbox, Later, Dropped, and Committed. Inbox, Later, and Dropped can be changed during review. Committed records keep their history and show the resulting task. The task tracks execution. |
| History | Chronological entries with timestamp, source channel, update text, optional source URL, and optional next step. Parallel contributions must remain visible. |
| Commit | Deliberate app action, one new task with an optional goal and date, safe retries, normal task and progress behavior, and no partial records on failure. Existing-task association can follow in a later release. |
| Agents | Authorized agents can capture, search, read, and append updates on their owner's records. The shareable skill documents correct matching, durable handoffs, and reporting saved IDs. |

V1 ships a responsive web workflow, the existing MCP server extension, and a repo-hosted skill. Native Android changes, offline sync, automatic capture from past chats, and promoting directly to a new goal are outside the first release.

## Acceptance checks

- Capture with only text; whitespace-only or over-limit input produces useful feedback.
- Capture, open, and review at phone width with a keyboard and visible focus. Search and status filters support loading, empty, and failure states.
- Add a proposed goal and verify no task or progress change. Two concurrent commits produce one task and one commitment outcome.
- Commit with or without a date and goal. An invalid or foreign goal is rejected without creating a task.
- Search and resume in a second client. Append two independent updates and retrieve both.
- A second account cannot discover, read, modify, or commit another owner's ideas.
- A failed commit remains recoverable. Task deletion preserves the idea and its commitment history.

## Pilot and rollout

Use synthetic records for local and CI verification. After authorized deployment, validate a real off-network phone capture and a cross-session handoff with a configured MCP client. Compare the workflow with the existing unscheduled-task pilot. Success is measured by the three-step capture, resume, and commit exercise plus the ten-second capture target. Record device and authentication constraints observed in the pilot.

## Decisions from the review

- Inbox, Later, and Dropped are reversible. Commit requires Inbox or Later. A deleted task leaves the idea Committed and displays that the task was deleted. Commit retries never recreate it.
- The original text is immutable. Search includes all states unless given an explicit status. History is newest first with stable ordering, and an update that omits the next step preserves it.
- The Ideas entry lives in the existing header. The task shortcut stays accessible at narrow widths. The commit form explicitly shows No goal and Unscheduled and keeps input available after recoverable errors.
- Use the configured web client identity to authorize commit at the API. The skill operates on the idea itself. Ownership and OAuth permissions apply independently of client instructions.
- Measure three signed-in phone saves from opening the reachable Ideas page to confirmed save. Verify at 320px and 390px, plus keyboard navigation and visible save and error status.
