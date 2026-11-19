# `plugins/terminal` — harness plugin

Decaf port of the required capability surface of upstream
`@deepseek-harness-tui/dsh-tui` 0.20.1. The upstream tree is reference-only
(audit `SAA-1886`, pin `0caaae2c`): nothing here imports or reads it at runtime.

## Layout

- `src/bundle.ts` — `terminalBundle`; the manifest entrypoint.
- `src/models/terminal-interaction.model.ts` — persisted question/approval rows.
- `src/services/TerminalInteractionService.ts` — create / wait / submit / cancel
  with the durable event append and the pending registry.
- `src/services/TerminalQuestionsService.ts` — user-question provider seat and
  the `ask_user_question` backend.
- `src/services/TerminalApprovalService.ts` — approval handler for the tool
  guard, fail-closed.
- `src/services/TerminalSurfaceService.ts` — web terminal surface queries and
  decisions.
- `src/tools/ask-user-question.tool.ts` — model-facing tool.
- `src/http/TerminalController.ts` — `/terminal/interactions` routes.
- `@decaf-ts/for-angular/terminal` (for-angular subpath export, compiled into
  the client build) — `TerminalSurfaceComponent` (`ngx-decaf-terminal-surface`:
  pending interactions and decisions), `TerminalQuestionComponent`
  (`ngx-decaf-terminal-question`: structured questions with options,
  multi-select, and secret answers), `TerminalApprovalComponent`
  (`ngx-decaf-terminal-approval`: tool-approval cards), plus the shared
  `types.ts` interaction contract (`TerminalInteractionKind`,
  `TerminalInteractionStatus`, question/approval payloads, answers, and
  decisions).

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
`dist/bundle.js`, boot a real harness server with the plugin allowlisted, and
exercise the question and approval round-trips through `/terminal/interactions`.
Build the plugin (`npm run build:plugins`) before boot.
