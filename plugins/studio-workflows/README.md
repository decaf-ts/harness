# @decaf-ts/harness-studio-workflows

Studio workflow canvas for the decaf harness. The plugin adds the page where a
person composes, inspects, and runs mixed-block workflows, plus the block
inspector tab.

## What it does

The workflow canvas is the authoring surface and the workflow page: workflows and
runs at the left, the canvas in the middle, the block inspector at the right. Blocks
can mix agent, tool, and control steps; the canvas scrolls, adds nodes from its
`+ node` menu, lists what started each run by page, shows the runs waiting for the
person and restores published versions. The first block editor chooses how a workflow
starts (manual, schedule, card, ticket or GitHub trigger) and the bar holds its switch
with the on/off/paused badge, next time, stop note and the window of what the trigger
received; the switch turns on only for a published workflow. The workflow engine, run
persistence, and streaming live in `src/backend/core/workflow` and the workflow
capability plugin, not in this package.

## What a command may do and where

A `command` block with a text in `command` runs with `bash -lc` through the runner of long
commands (`SubprocessService`), isolated by the same sandbox as a conversation with the default
mode; a refused or absent isolation fails the block. A person pauses a live run with Pause (the
block at work ends first, then the row is stored `paused` and the run stream keeps its place);
Go on resumes it, also after a restart, without repeating finished blocks; a block paused in the
wait of a try keeps its tries and spend and goes on from its next try. Validation warns
(Worth a look) when a command can be reached from the first block with no human gate before it,
without refusing the document. It runs in the folder of the card of the run
(`worktree.path`, else the card's workspace), else in the workspace of the workflow's project;
without one the block fails with "Choose a project with a workspace". Every `{{path}}` of the
command becomes `${WF_<n>}` with the value in the environment (the same path keeps the same name),
and `WF_INPUT` and `WF_LAST` are always given: a value of the run is never written in the command
text, and inside single quotes the shell does not expand it. Values are cut at 32,000
characters; the command's time limit is `config.timeoutMinutes` (1 to 60, default 10). Exit 0
answers the standard output (last 20,000 characters, masked); any other exit fails with
"The command ended with <code>" and the last 20 lines of stderr (or stdout when stderr is empty),
each cut at 500 characters and masked. Cancelling the run or reaching the limit ends the command
and what it started. A person running the workflow passes the human check once for a command;
a limited remote device cannot run, resume or publish a workflow with a command (`403`).

## What an agent block may make

An `agent` block with `config.makesCards: true` (the inspector switch "It may make cards on the
board", or the "+ node" row "Create board tasks") runs its agent with `board_task_create`: the
agent writes cards all or none, in `backlog`, each once per block and title, with needs, criteria
and a published agent, waiting for a person to start them. A card a workflow made does not start
that workflow again. Cards are listed under the block in the run detail, up to ten buttons that
open `/orchestration?task=<id>` (more shown as "and N more"); when the board plugin is off the
cards are still made and the buttons are hidden.

## A gate with a time and more than one approval

A `human` block may carry `config.deadlineHours` (0.1 to 720, absent waits with no limit),
`config.onDeadline` (`remind` default, or `reject`) and `config.approvals` (1 to 5, default 1).
Validation refuses out-of-range limits (`limits.deadlineHours`, `limits.approvals`,
`limits.onDeadline`) and accepts a `failed` edge from a gate for the late refusal; it never
refuses a gate asking for approvals of another device. The editor shows the waiting time and
approval count on the block and, in the run detail, the time left (or how late it is), who
already approved and whether this viewer did; when the computer or the admitted device already
approved, its approving buttons are disabled and the answer says to approve elsewhere.

The gate waits until the approvals count is reached, each recorded once per `by.id` (the computer
or the admitted remote device; the request body never says who approved). Fewer than needed
stores the approval with `updateIfVersion`, emits `workflow/gate` again with the approvals and
needed count, and the run keeps waiting; the same device twice is `409` "This device already
approved". One refusal ends the gate at once, whoever gives it. Two approvals at once are
serialised by the run row version so none is lost. When a timed gate opens, the core stores one
one-instant schedule row (`gate-<runId>-<hash8(nodeId)>`, target kind `gate`) that is deleted when
the gate is answered or the run ends, is cancelled, or its workflow is removed; the schedule
list and the schedule tools never show gate rows. At the due time, `remind` marks the gate
`late`, publishes `workflow/gate-late` once (the inbox turns it into a warning item "Workflow gate
waiting") and keeps waiting; `reject` answers the gate with a refusal, which sends the run along a
`failed` edge when the gate has one or blocks the run with "Nobody answered in <n> hours". A time
missed while the server was down is delivered once at the next start.

## What it contributes

- **Workflows page** at `/studio/workflows` and `/studio/workflows/:workflowId` — the
  workflow canvas for composing and running mixed blocks; the page is a route of the application,
  guarded while the plugin is off, and the canvas keeps the chosen workflow in the address.
- **Block inspector tab** — inspect and configure the selected workflow block
  (`scope: ["workflow"]`).

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Workflow runs, roles, subagents, and
presets are configured through the workflow capability plugin and core
workflow services.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. Build it, then allowlist it at boot:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-studio-workflows node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/studio-workflows` in place and needs no npm-workspace
symlink. `PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the
plugin removes the canvas and inspector tab; persisted workflow definitions and
runs stay in core. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core workflow engine.
- The `@decaf-ts/harness-workflow` capability plugin for roles, subagents,
  presets, and bundled skills used by a run.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The canvas is missing** — the plugin is not enabled. Add its package name to
  `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **A run fails immediately** — check the workflow capability plugin and the
  selected provider; the canvas only authors and starts the run.
- **Nothing scrolls or no add affordance appears** — reload after enabling the
  plugin so the client contribution catalog is current.
