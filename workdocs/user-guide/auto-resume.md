# Resume interrupted sessions — quick reference

The **auto-resume** feature deals with the conversations a harness restart or
crash interrupted. On the next start the plugin finds the sessions whose latest
turn was still open, then either continues each one with a single logged
continuation turn or lists it for a user decision, depending on policy. Nothing
continues on its own while the policy is `ask` (the default).

The feature is a backend plugin, `@decaf-ts/harness-session-auto-resume` (plugin
id `session-auto-resume`), plus two `for-angular` surfaces: the sidebar
**Recoverable** group and the inline recovery card in the chat page. With the
plugin disabled neither surface mounts — no card, no group, no placeholder — and
its HTTP route does not exist.

## Enable the plugin

Build the plugin (`npm run build:plugins` builds every workspace plugin,
including this one) and make `@decaf-ts/harness-session-auto-resume`
discoverable through a configured plugin root, `node_modules`, or
`~/.decaf-harness/plugins`. Then enable it like any v2 plugin:

- boot allowlist: add the package to `plugins.enabled`, for example
  `PLUGINS__ENABLED__0=@decaf-ts/harness-session-auto-resume`;
  `plugins.disabled` is the kill-switch and wins over it.
- live toggle: `POST /plugins/session-auto-resume/enable` and
  `POST /plugins/session-auto-resume/disable` (the Plugins page uses the same
  endpoints).

The plugin declares the `models`, `services`, `controllers`, `events`, and `llm`
capabilities and registers three durable models: `AutoResumeMarker` (one row per
session whose latest turn is open), `AutoResumeState` (the `settled` crash-loop
flag), and `AutoResumeRun` (per-run reports until the user closes them). Enabling
and disabling are reversible: stored markers and reports survive for the next
enable.

## Startup policies

Configuration is read from `SESSION_AUTO_RESUME__*` variables; omitted fields
take the defaults.

| Env variable | Field | Default | Meaning |
|:--|:--|:--|:--|
| `SESSION_AUTO_RESUME__POLICY` | `policy` | `ask` | Action after a process that **settled**: `resume`, `ask`, or `off`. |
| `SESSION_AUTO_RESUME__UNSETTLED_POLICY` | `unsettledPolicy` | `ask` | Action after a process that stopped before settling (a crash loop). |
| `SESSION_AUTO_RESUME__SETTLE_MS` | `settleMs` | `60000` | Milliseconds after startup and after each restoration start before the process counts as settled. |
| `SESSION_AUTO_RESUME__CONCURRENCY` | `concurrency` | `2` | Most sessions restored at the same time. |
| `SESSION_AUTO_RESUME__SELECTION_LIMIT` | `selectionLimit` | `10` | Most undecided sessions the recovery card lists one by one. |

Each policy is one of:

| Policy | Effect |
|:--|:--|
| `resume` | Restore the session and send exactly one continuation turn automatically. |
| `ask` | Mark the session `awaiting-decision` and list it until the user resumes or dismisses it. |
| `off` | Forget the interrupted session at startup; no card row and no continuation. |

The default is deliberately safe: `ask` never invokes the model without a user
decision, because automatic continuation spends money. Set
`SESSION_AUTO_RESUME__POLICY=resume` to continue interrupted sessions
automatically after a normal restart. A session an earlier `ask` left undecided
is asked again on a later restart — an undecided session never becomes automatic
on its own. To stop a restart loop by hand, set both policies to `off` or disable
the plugin.

## Crash-loop protection

`previousRun` records how the previous process ended. It is `settled` when that
process ran for `settleMs` after starting and after its latest restoration;
otherwise it is `unsettled`, which is how a crash loop looks. An `unsettled`
previous process selects `unsettledPolicy` instead of `policy`, so a
continuation that keeps crashing the harness does not keep auto-resuming by
default. The card shows a crash-loop note when `previousRun === "unsettled"`.

A process that runs past `settleMs` and only then crashes counts as **settled**,
so `policy` applies on the next start.

## Sidebar **Recoverable** group

The app shell renders the group from the shared recovery service. It is the
primary entry: it lists every session the server marked `awaiting-decision`,
each with an **interrupted** badge, so a user who lands on Sessions can still
find them when the inline card is not on screen. Selecting an item opens that
session.

The group is purely presentational and renders **nothing** when there is nothing
to recover — an empty list, no heading, no placeholder. The host does not mount
it at all while the plugin is disabled. Every item is a native keyboard-focusable
button with the full title as a tooltip.

## Inline recovery card

The chat page renders one card for the current view. Each row is one recovery
candidate:

| Status | Meaning | Actions |
|:--|:--|:--|
| `awaiting-decision` | The turn was interrupted and waits for the user. | **Resume**, **Dismiss** |
| `queued` | Waiting for a `concurrency` slot. | none (progress only) |
| `resuming` | The continuation turn is running. | none (progress only) |
| `resumed` | Restoration finished. | **Dismiss** (clears it from this run's report) |
| `failed` | Restoration ended without a continuation. | **Dismiss** (clears it); the `error` is shown |

The header states the effective policy (`policy: resume|ask|off`) and whether it
came from a crash loop. When undecided rows exist the card also offers **Resume
all** and **Dismiss all** for the whole backlog. Unclosed reports from earlier
runs are listed separately, each with **Acknowledge** to delete that report.

The card caps undecided rows at `selectionLimit` and reports the remainder as
"+N more sessions need a decision"; every progress row still renders. A negative
limit disables the cap.

The card never starts a turn on its own: every continuation is a user decision,
and every action is disabled while a decision request is in flight. It renders
nothing when the view is empty (enabled but idle) and is not mounted when the
plugin is disabled. Accessibility: the root is a labelled `role="region"` with
`aria-busy` during a request, all actions are native buttons with visible focus,
and errors/notes use `role="alert"` / `role="status"`.

## Disabled behavior

When the plugin is disabled or uninstalled:

- no startup hook runs, no session is marked, and no turn is continued;
- `/session-auto-resume` is unmounted and answers **404**;
- the sidebar group and the inline card are absent, not merely empty — no card,
  no group, no placeholder;
- stored markers and earlier-run reports are retained for the next enable.

## HTTP contract

The routes mount at `/session-auto-resume` only while the plugin is enabled:

| Method | Path | Description |
|:--|:--|:--|
| `GET` | `/session-auto-resume` | Current `SessionAutoResumeView`. |
| `POST` | `/session-auto-resume/decide` | Apply one decision; returns the next view. |
| `GET` | `/session-auto-resume/stream` | SSE stream of whole view frames, for programs outside the page. |

The recovery card follows the `Recovery` item of the updates entry (item `all`):
at each event it reads `GET /session-auto-resume` again. The `/stream` route
stays for programs outside the page.

Decision body:

```json
{
  "resume": ["<undecided session id>"],
  "dismiss": ["<undecided session id>", "<settled session id>"],
  "acknowledge": ["<earlier run id>"]
}
```

`resume` and `dismiss` name undecided sessions; `dismiss` also clears settled
items from this run's report; `acknowledge` deletes earlier run reports. Ids in
any other state are ignored server-side. The live stream emits whole
`SessionAutoResumeView` frames, so a missed frame is recoverable from the next
one.

`for-angular` does **not** import the plugin package: its root pulls in NestJS,
so the browser library mirrors the plugin's framework-free `contracts.ts`
(`SessionAutoResumeView`, the decision/policy types, and the descriptor) in
`plugins/session-auto-resume/src/ui/components/harness-recovery.types.ts`. The plugin's
`src/contracts.ts` remains the source of truth; fields and routes must stay in
sync, and a mismatch is a contract defect, not a local change.

## What the model sees

Each resumed session receives exactly one durable `user/message` with
`source.kind: "session-auto-resume"`. It tells the model the harness restarted
mid-work, to check the outcome of interrupted tool calls before repeating them,
and that interrupted subagents will not reply on their own. The turn is part of
the normal history and the transcript records why it started.

## Limitations

- A turn that starts moments before a crash may not have a durable marker yet
  and is not resumed.
- A failed restoration is reported once and is not retried automatically.
- A process that runs past `settleMs` and then crashes counts as settled, so
  `policy` (not `unsettledPolicy`) applies.
- Only sessions that started a turn while the plugin was enabled gain markers.

See [`../../plugins/session-auto-resume/README.md`](../../plugins/session-auto-resume/README.md)
for the plugin implementation and [`user-guide.md`](./user-guide.md) for the
full UI guide.
