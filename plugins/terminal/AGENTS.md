# `plugins/terminal` — harness plugin

Decaf port of the required capability surface of upstream
`@deepseek-harness-tui/dsh-tui` 0.20.2. The upstream tree is reference-only
(audit `SAA-1886`, pin `0caaae2c`; refreshed 2026-12-02 to `f3f7e7ce` by
SAA-2194): nothing here imports or reads it at runtime.

## Layout (v2, `shared`-first)

- `src/shared/` — the persisted `TerminalInteraction` model, the
  `@panel`-decorated read-only `TerminalSettings` model, pure interaction
  contracts, the `TerminalEnvironment` config, and the error hierarchy.
  Imported by both the backend and the client.
- `src/backend/` — the interaction, question, approval, and surface services;
  the `ask_user_question` tool; the `/terminal/interactions` controller; and
  `terminalBundle` for the imperative seams. Node-only.
- `src/ui/` — the client-facing entry; re-exports the shared decorated models
  so the client contribution plane can resolve `terminal.settings` by manifest
  id without importing backend services.
- Root-level `bundle.ts`, `config.ts`, `contracts.ts`, `errors.ts`,
  `interactions.ts`, `models/`, `services/`, `tools/`, and `http/` are thin
  re-export shims kept for existing deep-import consumers; new code imports
  the `shared/`/`backend/` roots directly.
- `@decaf-ts/for-angular/terminal` (for-angular subpath export, compiled into
  the client build) — `TerminalSurfaceComponent` (`ngx-decaf-terminal-surface`:
  pending interactions and decisions), `TerminalQuestionComponent`
  (`ngx-decaf-terminal-question`: structured questions with options,
  multi-select, and secret answers), `TerminalApprovalComponent`
  (`ngx-decaf-terminal-approval`: tool-approval cards), plus the shared
  `types.ts` interaction contract (`TerminalInteractionKind`,
  `TerminalInteractionStatus`, question/approval payloads, answers, and
  decisions).

## Manifest and contributions

- v2 manifest: `apiVersion: 2`, `id: "terminal"`, `entry: "./lib/esm/index.js"`,
  capabilities `panels`, `models`, `tools`, `services`, `controllers`, `events`.
- The `@panel({ id: "terminal.settings", slot: "sidebar", … })` decorator on
  `TerminalSettings` is the plugin's client contribution; the loader v2 entry
  scan publishes it to the server catalog and the client plane renders it from
  the shared model decoration. The settings model mirrors
  `TerminalEnvironment.terminal` read-only.
- The imperative registrations (persisted model, question tool and provider
  seat, approval handler, controller, SSE) stay in the `terminalBundle` escape
  hatch because they are not model metadata; each is pushed through
  `ctx.effect` so disable unwinds it.

## Invariants

- Every service is a core `@service(...)`; public/protected methods take
  trailing contextual args and resolve logging through `logCtx(...)`.
- Every failure thrown from the plugin is a decaf `BaseError` subclass; no raw
  `Error`, no `console.*`.
- The bundle registers everything through `ctx.effect`; disabling the plugin
  removes the tool, controller, model, SSE contribution, and approval handler and
  restores the previous handler.
- Approval handling preserves the harness guard modes. A missing handler,
  timeout, abort, or cancellation is a deny (`APPROVAL_UNAVAILABLE`), never an
  allow.
- Approval-kind `/terminal/interactions/:id/answer` and `/cancel` are
  human-authenticated through `harness-approval-access` (static credential,
  configured desktop secret, or a single-use `POST /approvals/session` nonce)
  with a server-derived actor; loopback alone and missing, invalid, expired, or
  reused credentials return `401` and leave the interaction pending. Question
  answer/cancel stays unauthenticated. When active, the plugin's approval
  handler replaces the approval broker for guarded-tool approvals.
- The question-provider seat is exclusive. A private symbol marks the host
  provider; an unverified incumbent produces an alert, never a silent
  replacement.
- The plugin is allowlist-gated. Registration alone must never activate it.

## Boundaries

Keep the upstream→decaf parity map in `../../PARITY.md` §4.1 current when this
package changes.

## Testing

Tests belong to the parent ticket's Tester child and live in the harness
`tests/unit` and `tests/integration` tree (`common/enforce-test-layout`). They
load the real `PluginLoaderService` over this package's real `package.json` +
`lib/esm/index.js`, boot a real harness server with the plugin allowlisted, and
exercise the question and approval round-trips through `/terminal/interactions`.
Build the plugin (`npm run build:plugins`) before boot.

## Panel/slot model and SDK location

- A panel targets a host slot through `PanelContribution.slot`; there is no
  `@slot` decorator. The validated panel→slot and slot-control model (add /
  replace / remove / order / width / weight, contribution keys, precedence and
  known gaps) is `PARITY.md` §4.3 and `src/plugins/AGENTS.md` "Panels, slots,
  and cross-plugin extension".
- Authoring helpers live in the workspace SDK at `harness/harness-plugin-sdk`
  (`@decaf-ts/harness-plugin-sdk`); this package's v2 manifest entry now points
  at the `build-scripts` ESM output (`./lib/esm/index.js`).
