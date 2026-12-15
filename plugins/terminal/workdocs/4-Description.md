### Description

Terminal front-door surface for the decaf harness: model-facing user questions, interactive approvals, and the web terminal surface

Harness plugin that ports the required capability surface of the upstream
`@deepseek-harness-tui/dsh-tui` 0.20.2 terminal front-door to the decaf harness.
It is **not** a line-by-line translation of the upstream Ink TUI. The upstream
security audit (`SAA-1886`, commit `0caaae2c`) returned **CLEAN** and authorized
a capability-surface port only; this package implements that surface.

## What it provides

| Upstream seam | decaf implementation |
|:--|:--|
| `ask_user_question` backend / `UserQuestionService` | `ask_user_question` tool + `TerminalQuestionsService` (`harness-terminal-questions`); the model-facing tool blocks on a persisted `TerminalInteraction` until the web surface answers. |
| User-question provider seat guard | `TerminalQuestionsService.registerProvider` keeps the upstream seat semantics: one provider, a private verification tag for the host provider, and a loud alert instead of a silent replacement for an unverified incumbent (a live `terminal/seat` alert on the EventBus). |
| Approval service (sandbox-escalation answerer) | `TerminalApprovalService` (`harness-terminal-approvals`) is wired as the `ToolRegistry` approval handler. It preserves the existing `auto` / `ask` / `never` guard modes and fails closed on timeout, abort, cancellation, or a missing interaction. |
| Interactive terminal front-door surface | `TerminalSurfaceService` (`harness-terminal-surface`) + `TerminalController` (`/terminal/interactions`) expose pending questions and approvals and accept answers/decisions. Durable `terminal/question`, `terminal/approval`, `terminal/answer`, and `terminal/decision` events ride the existing session event stream (and therefore SSE). |
| Preset/patch and plugin admission invariants | Kept at the decaf layer instead of ported code: allowlist-gated activation (`PluginLoaderService`), reversible bundle effects, and the seat guard above. |

The reusable web components for the surface live in `for-angular` under a
dedicated export, not in this package. The backend contract below is the
consumer contract.

## Activation (allowlist-gated)

The plugin is a `plugins/*` npm-workspace package. It activates only through the
harness allowlist; discovery alone never activates it:

```bash
# from harness/ — build the plugin first
npm run build
npm run build:plugins

# then boot the web server with the plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-terminal \
HARNESS__GUARD=ask \
node bin/harness.cjs web

# or boot every built plugin from compiled source in place
npm run mmpm
```

The default `source` loading mode reads the built package from
`plugins/terminal` in place; `PLUGINS__MODE=npm` loads npm-installed modules
instead and `PLUGINS__MODE=auto` resolves to `source` when source roots are
configured. See [plugin loading modes](../../workdocs/plugin-loading-modes.md).
Operators can also toggle the plugin live through
`POST /plugins/:id/enable` and `POST /plugins/:id/disable` — the tool, approval
handler, and controller effects unwind in reverse, while model REST routes only
exist for models registered before boot.

Config is read with `Environment.accumulate` under `TERMINAL__...`:

| Variable | Default | Meaning |
|:--|:--|:--|
| `TERMINAL__QUESTIONS__ENABLED` | `true` | Mount the user-question seam. |
| `TERMINAL__QUESTIONS__TIMEOUT_MS` | `300000` | Question auto-cancel deadline. |
| `TERMINAL__APPROVAL__ENABLED` | `true` | Mount the interactive approval answerer. |
| `TERMINAL__APPROVAL__TIMEOUT_MS` | `300000` | Approval auto-cancel deadline (fails closed). |
| `TERMINAL__SURFACE__ENABLED` | `true` | Mount the `/terminal` HTTP surface. |

## HTTP contract

All routes flow a decaf request context and use the persisted interaction rows.

- `GET /terminal/interactions?sessionId=<id>` — pending interactions.
- `GET /terminal/interactions/:id` — one interaction snapshot.
- `POST /terminal/interactions/:id/answer` — body `{ "answer": { ... }, "reason"?: string }`.
  - Questions: `answer.answers` is the ordered answer array.
  - Approvals: `answer.approved` is the decision boolean.
- `POST /terminal/interactions/:id/cancel` — body `{ "reason"?: string }`.

Live and replayable events are appended to the session log with
`type` values `terminal/question`, `terminal/approval`, `terminal/answer`, and
`terminal/decision`; each payload carries `{ "interaction": <snapshot> }`.

## Build

```bash
npm run build:plugins   # from harness/
```

The package is an npm workspace member under `harness/plugins/*`. Its
`package.json` declares the v2 `decaf.plugin` manifest
(`apiVersion: 2`, `id: "terminal"`, `entry: "./lib/esm/index.js"`); the command
above compiles `src/` into that ESM entrypoint. At boot the harness
`PluginLoaderService` imports the entry, scans it for the decorated
`terminal.settings` contribution and the `terminal` bundle, and registers them
after the built-in profile bundles — but only when the package name is
allowlisted (see Activation above).

## Dropped with reason

Upstream is a ~2.6k-file Ink terminal application. The audit marked the
following out of scope; they are deliberately absent: Ink screens/components,
terminal protocol rendering, the self-updater (audit A-1), Windows
installer/notify helper, migration adapters, Claude/Codex backend adapters,
usage statistics, branding/whale assets, and the IDE channel. Workspaces,
command trees, settings sections, scenes, plugin-host, and extensions were not
required by the audit inventory. Upstream artifacts are never imported at
runtime; the plugin has no dependency on `upstream/`.

## Run and demo

The harness usage guide (`workdocs/5-HowToUse.md`, "Shipped plugin" and
"Terminal page" sections) walks through building, allowlisting, booting, and
driving a question/approval round-trip end to end.
