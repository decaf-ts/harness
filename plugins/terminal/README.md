[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-terminal

Terminal front-door surface for the decaf harness: model-facing user questions, interactive approvals, and the web terminal surface

![Licence](https://img.shields.io/github/license/decaf-ts/harness.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/harness?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/harness?style=plastic)

[![Build & Test](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/harness.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/harness.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/harness.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/harness.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/harness.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/harness.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fharness%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-terminal.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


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
| Approval service (sandbox-escalation answerer) | `TerminalApprovalService` (`harness-terminal-approvals`) is wired as the `ToolRegistry` approval handler and preserves the existing `auto` / `ask` / `never` guard modes, failing closed on timeout, abort, cancellation, or a missing interaction. When enabled it replaces the approval broker as the guard's handler, so guarded-tool approvals use approval-kind `/terminal/interactions/:id/{answer,cancel}` rather than `/approvals/:id`. |
| Interactive terminal front-door surface | `TerminalSurfaceService` (`harness-terminal-surface`) + `TerminalController` (`/terminal/interactions`) expose pending questions and approvals and accept answers/decisions. Approval-kind answers and cancellations require a verified human credential or single-use nonce (`401` on loopback without one) and record a server-derived actor; question-kind answers/cancels remain unauthenticated. Durable `terminal/question`, `terminal/approval`, `terminal/answer`, and `terminal/decision` events ride the existing session event stream (and therefore SSE). |
| Preset/patch and plugin admission invariants | Kept at the decaf layer instead of ported code: allowlist-gated activation (`PluginLoaderService`), reversible bundle effects, and the seat guard above. |

The reusable web components for questions and approvals live in `for-angular`
under a dedicated export; the terminal panel lives in this package (see
[Terminal UI](#terminal-ui)). The backend contract below is the consumer contract.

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
Read routes are loopback-usable; approval-kind mutations are human-authenticated
even on loopback.

- `GET /terminal/interactions?sessionId=<id>` — pending interactions.
- `GET /terminal/interactions/:id` — one interaction snapshot.
- `POST /terminal/interactions/:id/answer` — body `{ "answer": { ... }, "reason"?: string }`.
  - Questions: `answer.answers` is the ordered answer array; answers stay unauthenticated.
  - Approvals: `answer.approved` is the decision boolean. Approval-kind answers
    require the verified human approval credential through
    `harness-approval-access`: a static credential in `x-harness-approval-token`
    (or `Authorization: Bearer`) matching `HARNESS__APPROVAL__TOKEN`,
    `HARNESS__AUTH__TOKEN`, or `HARNESS__HOST__TOKEN`; the desktop secret in
    `x-harness-desktop-secret` matching `HARNESS__HOST__DESKTOP_SECRET` or
    `HARNESS__HOST__DESKTOP__SECRET`; or a short-lived single-use nonce minted
    by `POST /approvals/session` and sent in `x-harness-approval-token` (or
    `Authorization: Bearer`). The recorded `actor` and `credentialSource` are
    server-derived (body-supplied identity fields are ignored and only
    `approved` is stored). Missing, invalid, expired, or reused credentials
    return `401` and leave the interaction pending; loopback alone is not
    authentication (fail closed `401`), and a missing verifier service also
    fails closed `401`.
- `POST /terminal/interactions/:id/cancel` — body `{ "reason"?: string }`.
  Approval-kind cancellations require the same human credential/nonce contract
  and record the server-derived actor; question-kind cancellations stay
  unauthenticated.

When the plugin is enabled, `terminalBundle` installs `TerminalApprovalService`
as the `ToolRegistry` approval handler (restoring the previous handler on
disable). Guarded-tool approvals therefore surface as approval-kind interactions
here rather than on the approval broker's `POST /approvals/:id`; the broker
remains mounted when enabled but receives no guarded-tool requests while the
terminal handler is active.

Live and replayable events are appended to the session log with
`type` values `terminal/question`, `terminal/approval`, `terminal/answer`, and
`terminal/decision`; each payload carries `{ "interaction": <snapshot> }`.

## Terminal UI

`@decaf-ts/harness-terminal/ui` (source in `src/ui`) exports `TerminalComponent`
(`ngx-decaf-terminal`), a terminal panel over the `/terminal/pty` routes. Its inputs
are `sessionId` (PTY owner), `apiBaseUrl`, `apiToken` and `transport`. The harness
client compiles it from source; until the ng-packagr build exists, the published
`./ui` subpath carries the shared models and types only: the component, the client and
the transport helpers below are not importable from the installed package yet.

### Replace the transport

An app with its own PTY backend implements `TerminalPtyTransport` and provides it
for every terminal:

```typescript
import { Injectable } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import {
  provideTerminalPtyTransport,
  type TerminalPtyAckFrame,
  type TerminalPtySnapshotFrame,
  type TerminalPtyStateFrame,
  type TerminalPtyTransport,
} from "@decaf-ts/harness-terminal/ui";

@Injectable()
export class MyPtyTransport implements TerminalPtyTransport {
  open(owner: string): Promise<TerminalPtySnapshotFrame> { /* ... */ }
  reconnect(owner: string, id: string): Promise<TerminalPtySnapshotFrame> { /* ... */ }
  input(owner: string, id: string, data: string): Promise<TerminalPtyAckFrame> { /* ... */ }
  resize(owner: string, id: string, cols: number, rows: number): Promise<TerminalPtyStateFrame> { /* ... */ }
  close(owner: string, id: string): Promise<TerminalPtyStateFrame> { /* ... */ }
}

bootstrapApplication(App, {
  providers: [provideTerminalPtyTransport(MyPtyTransport)],
});
```

For one terminal only, pass an instance: `<ngx-decaf-terminal [transport]="pty" />`.
The terminal chooses once, when it opens: the `transport` input, then the app-wide
class, then the default HTTP client (`TerminalPtyClient`).

## Build

```bash
npm run build:plugins   # from harness/
```

The package is an npm workspace member under `harness/plugins/*`. Its
`package.json` declares the v2 `decaf.plugin` manifest
(`apiVersion: 2`, `id: "terminal"`, `entry: "./lib/esm/index.js"`); the command
above compiles `src/shared` and `src/backend` into that ESM entrypoint. At boot the harness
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


### How to Use

`@decaf-ts/harness-terminal` is a `plugins/*` npm-workspace package. Build it,
then allowlist it when booting the harness. The default `source` loading mode
reads the built package from its own folder in place, so no npm-workspace
symlink and no `node_modules` staging copy is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-terminal node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead.
`PLUGINS__MODE=auto` (the default) resolves to `source` when a compiled-source
root or plugin directory is configured. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) for the full
matrix and the [plugin catalog](../../workdocs/plugin-catalog.md) for what every
first-party plugin contributes.

See the [harness usage guide](../../workdocs/5-HowToUse.md) for configuration,
HTTP surface, and the full plugin lifecycle.


### Related

[![Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=harness)](https://github.com/decaf-ts/harness)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/TiagoVenceslau/)



#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions, please [create a new issue](https://github.com/decaf-ts/harness/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](../../workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](../../workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is released under the license detailed in [LICENSE.md](./LICENSE.md).

By developers, for developers...

