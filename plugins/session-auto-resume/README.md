# @decaf-ts/harness-session-auto-resume

Continue the conversations a harness restart or crash interrupted.

## Summary

When this v2 plugin is enabled, every ordinary session whose model turn is
running is marked durably. On the next start the plugin restores each
interrupted session and sends it **exactly one** logged continuation turn, or
lists it in a recovery card and waits for a decision when the policy is `ask`.
If the previous process stopped almost immediately after starting (a crash
loop), `unsettledPolicy` applies instead of `policy`, which stops an automatic
continuation loop.

The plugin is self-sufficient: when it is not enabled, no startup hook runs, no
session is marked, and the `/session-auto-resume` routes do not exist. Enabling
and disabling it are reversible effects; stored markers and run reports remain
for the next enable.

## Use this package

Build the workspace and boot the harness with the package allowlisted. The
default `source` loading mode reads the built package from
`plugins/session-auto-resume` in place; `npm run mmpm` boots every built
plugin:

```bash
# from harness/
npm run build
npm run build:plugins

# boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-session-auto-resume node bin/harness.cjs web

# or boot every built plugin
npm run mmpm
```

The plugin declares the `models`, `services`, `controllers`, `events`, and `llm`
capabilities and registers three durable models:

| Model | Table | Purpose |
|:--|:--|:--|
| `AutoResumeMarker` | `harness_session_auto_resume_markers` | One row per session whose latest turn is open; the candidate list a restart scans. A conversation deleted for good removes its marker on `workspace/session-deleted`. |
| `AutoResumeState` | `harness_session_auto_resume_state` | One singleton row holding the `settled` crash-loop flag. |
| `AutoResumeRun` | `harness_session_auto_resume_runs` | Per-run reports of resumed and failed sessions, until the user closes them. A conversation deleted for good is removed from the report items (and the row deleted when empty) on `workspace/session-deleted`. |

## Configuration

Configuration is read from `SESSION_AUTO_RESUME__*` variables; omitted fields
take the defaults.

| Field | Default | Meaning |
|:--|:--|:--|
| `policy` | `ask` | What to do with interrupted sessions after a settled process: `resume`, `ask`, or `off`. |
| `unsettledPolicy` | `ask` | The same choice after a process that stopped before settling, as a crash loop does. |
| `settleMs` | `60000` | Milliseconds after startup and after each restoration start before the process counts as settled. |
| `concurrency` | `2` | Most sessions restored at the same time. |
| `selectionLimit` | `10` | Most undecided sessions the recovery card lists one by one. |

The default is deliberately safe: `ask` never invokes the model without a user
decision. Set `policy=resume` to continue interrupted sessions automatically
after a normal restart.

`resume` restores the session and sends the continuation turn. `ask` lists it
until the user continues or dismisses it. `off` forgets it at startup. To stop
a restart loop by hand, set both policies to `off` or disable the plugin.

## Which sessions resume

At startup the plugin applies the selected policy to every marker without
reading the session log. When a session is restored, the core turn-tracking hook
projects its latest turn from the append-only log: it continues the session only
when the tail is **open** (a `turn/start` with no `turn/end`) or was explicitly
sealed as **interrupted**. A stale marker whose turn ended normally is forgotten
without a message. A session already running in this process is skipped. A room (`Session.room`), like an orchestration or a task run, is not resumed and gets no marker.

Restoration runs at most `concurrency` at a time. A continuation that crashes the
process leaves the next start **unsettled**, so `unsettledPolicy` (default `ask`)
prevents an automatic crash loop.

## Model experience

Each resumed session receives one durable `user/message` with
`source.kind: "session-auto-resume"`:

```text
The harness was restarted while you were working in this session. The user wants
you to continue the previous work. Review the conversation, check the outcome of
any interrupted tool calls before repeating them, and continue from where you
stopped. Subagents that were running were interrupted too and will not reply on
their own; continue them or delegate again if you still need their results.
```

## HTTP surface

Mounted at `/session-auto-resume` only while the plugin is enabled:

| Method | Path | Description |
|:--|:--|:--|
| `GET` | `/session-auto-resume` | Current `SessionAutoResumeView`. |
| `POST` | `/session-auto-resume/decide` | `{ resume?: string[], dismiss?: string[], acknowledge?: string[] }`. |
| `GET` | `/session-auto-resume/stream` | Server-sent view frames, for programs outside the page. |

The recovery card is a separate `for-angular` contribution; it consumes
`SESSION_AUTO_RESUME_DESCRIPTOR` and the view/decision types from this package.
The page follows the `Recovery` item of the updates entry (`RECOVERY_UPDATES`,
item `all`): each event of the recovery channel tells the card to read the view
again by its route, and the stream route stays for programs outside.

## Implementation

| File | Responsibility |
|:--|:--|
| `src/services/SessionAutoResumeService.ts` | Marker observation, startup scan, policy selection, settle/crash-loop flag, bounded restoration, decisions, run reports. |
| `src/models/auto-resume.models.ts` | The three durable models. |
| `src/http/SessionAutoResumeController.ts` | View, decision, and SSE routes. |
| `src/backend/updates/RecoverySource.ts` | The `Recovery` item of the updates entry (`all`): `changed()` alone at each recovery event. |
| `src/bundle.ts` | Reversible registration of models, service, controller, recovery source, and startup run. |
| `src/contracts.ts` | Wire types, policy vocabulary, and the descriptor. |

The core hook lives in `@decaf-ts/harness`'s `src/backend/core/session/turnTracking.ts`
(service key `harness-turn-tracking`); it marks turns in progress from durable
`session/event` frames and projects interrupted tails from the session log.

## Limitations

- A turn that starts moments before a crash may not have a durable marker yet
  and is not resumed.
- A failed restoration is reported once and is not retried automatically.
- A process that runs past `settleMs` and then crashes counts as settled.
- Only sessions that started a turn while the plugin was enabled gain markers.
- A conversation of a team (`orchestration`) or of a task (`taskId`) is not its work:
  no marker is written for it, and a marker left for it is deleted at the scan;
  the task flow recovers those conversations. A row that cannot be read is treated
  as an ordinary conversation.
