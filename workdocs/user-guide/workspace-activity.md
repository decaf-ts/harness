# Workspace activity, archive and bounded indexing — quick reference

The workspace registry reports what each workspace is doing, refuses to archive
work that is still running unless asked to stop it, can archive a whole
workspace at once, and indexes a bounded batch of sessions so the workspace page
can show titles, models and progress without loading every session.

Everything here is additive: `apiVersion` stays **2**, there is no new plugin
kind, and no existing route changes shape. A server booted without a session
store or event bus simply does not expose the activity surface.

## Where the descriptor lives

The registry attaches an optional `activity` descriptor to each workspace view.
It appears on the normal workspace reads — no extra call:

| Method | Path | Returns |
|:--|:--|:--|
| `GET` | `/workspaces` | Array of `WorkspaceView`; each may carry `activity`. |
| `GET` | `/workspaces/:id` | One `WorkspaceView`; may carry `activity`. |
| `GET` | `/workspaces/:id/activity` | The standalone `WorkspaceActivityView`; 404 when the workspace is unknown. |

`WorkspaceActivityView` has three optional fields:

| Field | Meaning |
|:--|:--|
| `activeSessions` | Sessions the workspace accounts that a provider reports active. |
| `archivedSessionIds` | The subset of the registry archive set this workspace accounts. |
| `index` | Bounded-index progress, present only once a run has work or has indexed something. |

### `running` / `waiting` / `idle`

Each entry in `activeSessions` carries a coarse `state`:

| State | When |
|:--|:--|
| `running` | A turn is running, or a provider reports the `turn` family. |
| `waiting` | The session is active but blocked elsewhere — a queued job, a pending schedule, an idle subagent family. |
| `idle` | Nothing is active. An idle session is **not listed** in `activeSessions`; the vocabulary keeps the value for clients that render a slot for an accounted session. |

Entries may also carry `title`, `model`, `updatedAt` and the full `activity`
list (each `{ kind, items? }`, for example `turn`, `job`, `subagent`,
`schedule`). Those fields are filled from the bounded index once it has resolved
the session, so a freshly booted server can report state before it reports
titles.

### No ghost surface

The descriptor is **omitted entirely** when the registry has neither a session
store nor a session activity bus. In that case `activeSessions`,
`archivedSessionIds` and `index` never appear — there is no empty card and no
index tag to render. Without a session store the index is also omitted even
when a bus is present, because no run can happen.

## Archiving one session

`POST /workspaces/sessions/:sessionId/archive`

The body is optional:

```json
{ "stopActivity": true }
```

Two paths:

- **Without `stopActivity`** the registry asks every `workspace/session-activity`
  provider (plus the built-in `turn` family) what still runs. Anything active
  returns **409 `WORKSPACE_SESSION_ACTIVE`** and nothing is written.
- **With `stopActivity: true`** the archive is persisted first, then the
  registry cancels the session's turns and dispatches `workspace/session-stop`.
  Running work is not awaited to settlement; a provider failure is logged and
  does not undo the archive.

An already-archived session is a no-op that returns the current archive set.
An unknown session returns 404 `WORKSPACE_SESSION_UNKNOWN`.

### The 409 retry flow

```text
POST .../archive            -> 409 WORKSPACE_SESSION_ACTIVE
POST .../archive {stopActivity:true} -> archive written, stops requested
```

The 409 lists the active families in its message, so a UI can explain what is
running before offering the stop-and-archive retry.

## Archive all

`POST /workspaces/:id/sessions/archive`

Archives every unarchived session the workspace accounts in **one durable
write** and drops their pins. The workspace and its session slots are left
intact so each session can still be restored individually. It returns
`{ workspaceId, archivedSessionIds, archived }`:

| Field | Meaning |
|:--|:--|
| `workspaceId` | The workspace that was archived. |
| `archivedSessionIds` | The registry-global archive set after the call. |
| `archived` | The ids newly archived by this call. |

Archive-all has no `stopActivity` option: if any candidate is active the call
writes nothing and returns 409. An unknown workspace returns 404; a workspace
with nothing left to archive returns an empty `archived` list.

## Bounded indexing

The registry indexes sessions in the background so the workspace page can show
metadata without an unbounded fan-out. Two knobs bound a run:

| Setting | Env variable | Default |
|:--|:--|:--|
| `indexConcurrency` | `HARNESS__WORKSPACES__INDEX_CONCURRENCY` | `4` |
| `indexLimit` | `HARNESS__WORKSPACES__INDEX_LIMIT` | `200` |

Both must be **positive integers**. An unset or empty variable keeps the default;
any other value fails boot with `ConfigurationError` (400) — it is not clamped.
At the API level the same values can be supplied as
`WorkspaceRegistryConfig.indexConcurrency` / `indexLimit`.

A run resolves at most `indexLimit` distinct session ids with at most
`indexConcurrency` `getSession` calls in flight, following the registry
workspace order (a newly created workspace is added first, so it is indexed
first when the limit truncates). A missing or unreadable session is recorded as
missing and does not abort the run.

Read or trigger a run:

| Method | Path | Purpose |
|:--|:--|:--|
| `GET` | `/workspaces/index` | Current status without starting a run. |
| `POST` | `/workspaces/:id/index` | Run one bounded pass over one workspace's sessions. |

Both return `WorkspaceIndexStatus`:

| Field | Meaning |
|:--|:--|
| `indexConcurrency` | Effective maximum resolutions in flight. |
| `indexLimit` | Effective maximum sessions per run. |
| `indexed` | Sessions the current or last run finished. |
| `pending` | Sessions inside the limit that have not started. |
| `inFlight` | Resolutions running right now. |
| `complete` | No work remains for the run. |

A repeated call while a run is in flight returns that run's status rather than
starting a second pass. Each settled run publishes an `index` frame
(`{ "type": "index", "index": { ... } }`) on the workspace SSE stream
(`GET /workspaces/stream`), alongside the existing baseline/upsert/order frames.

## Provider channels

Plugins report and react to session activity without importing harness internals:

| Channel | Mode | Use |
|:--|:--|:--|
| `workspace/session-activity` | waterfall | Prepend `{ kind, items? }` entries to `next(payload)`; a non-empty result blocks a plain archive. |
| `workspace/session-stop` | parallel | Stop your own session work after a `stopActivity` archive. |
| `workspace/session-archived` | parallel | Register archive follow-up for a newly archived session. |
| `workspace/session-unarchiving` | parallel | Admit an unarchive; a rejection retains the archived state. |

## No new plugin surface

This is a core change inside the workspace registry, controller and boot
bundle. `apiVersion` stays `2`, there is no new plugin kind, and no plugin
manifest needs to change to read the descriptor, archive, or observe the index
frame.
