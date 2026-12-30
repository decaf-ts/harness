[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-terminal

Terminal front-door surface for the decaf harness: interactive approvals, the web terminal surface and the PTY panel (agent questions live in the core)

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

Terminal front-door surface for the decaf harness: interactive approvals, the web terminal surface and the PTY panel (agent questions live in the core)

Harness plugin that ports the required capability surface of the upstream
`@deepseek-harness-tui/dsh-tui` 0.20.2 terminal front-door to the decaf harness.
It is **not** a line-by-line translation of the upstream Ink TUI. The upstream
security audit (`SAA-1886`, commit `0caaae2c`) returned **CLEAN** and authorized
a capability-surface port only; this package implements that surface.

## What it provides

| Upstream seam | decaf implementation |
|:--|:--|
| User questions (`UserQuestionService` + legacy provider seat) | Moved to the core: `ask_user` (hidden alias `ask_user_question`) over `InteractionService` and the always-mounted `/interactions` routes. The terminal plugin keeps no question service, provider seat or question tool; legacy `terminal/question` rows still read and settle through the routes below. |
| Approval service (sandbox-escalation answerer) | `TerminalApprovalService` (`harness-terminal-approvals`) is wired as the `ToolRegistry` approval handler and preserves the existing `auto` / `ask` / `never` guard modes, failing closed on timeout, abort, cancellation, or a missing interaction. When enabled it replaces the approval broker as the guard's handler, so guarded-tool approvals use approval-kind `/terminal/interactions/:id/{answer,cancel}` rather than `/approvals/:id`. |
| Interactive terminal front-door surface | `TerminalSurfaceService` (`harness-terminal-surface`) + `TerminalController` (`/terminal/interactions`) expose pending approvals and legacy question rows and accept answers/decisions. Approval-kind answers and cancellations require a verified human credential or single-use nonce (`401` on loopback without one) and record a server-derived actor; legacy question-kind answers/cancels remain unauthenticated. Durable `terminal/approval`, `terminal/decision`, and legacy `terminal/question`/`terminal/answer` events ride the existing session event stream (and therefore SSE). |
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

Config is read with `Environment.accumulate` under `TERMINAL__...`. The approval values only
fill the settings row the first time it is created: after that, the settings page decides.

| Variable | Default | Meaning |
|:--|:--|:--|
| `TERMINAL__APPROVAL__ENABLED` | `true` | Mount the interactive approval answerer. |
| `TERMINAL__APPROVAL__TIMEOUT_MS` | `300000` | Approval auto-cancel deadline (fails closed). |
| `TERMINAL__SURFACE__ENABLED` | `true` | Mount the `/terminal` HTTP surface. |
| `TERMINAL__LIVE__MAX_PER_SESSION` | `3` | Maximum live user terminals per session (agent ones do not count). |
| `TERMINAL__LIVE__GRACE_MS` | `30000` | Reconnect grace before a lost page's terminals close. |
| `TERMINAL__LIVE__TRANSCRIPT_BYTES` | `1048576` | Raw transcript kept per terminal for replay. |

## HTTP contract

All routes flow a decaf request context and use the persisted interaction rows.
Read routes are loopback-usable; approval-kind mutations are human-authenticated
even on loopback.

- `GET /terminal/interactions?sessionId=<id>` — pending terminal interactions.
- `GET /terminal/interactions/:id` — one interaction snapshot.
- `POST /terminal/interactions/:id/answer` — body `{ "answer": { ... }, "reason"?: string }`.
  - Legacy questions: `answer.answers` is the ordered answer array; answers stay unauthenticated.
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
  and record the server-derived actor; legacy question-kind cancellations stay
  unauthenticated.

When the plugin is enabled, `terminalBundle` installs `TerminalApprovalService`
as the `ToolRegistry` approval handler (restoring the previous handler on
disable). Guarded-tool approvals therefore surface as approval-kind interactions
here rather than on the approval broker's `POST /approvals/:id`; the broker
remains mounted when enabled but receives no guarded-tool requests while the
terminal handler is active. The interaction carries every argument of the call
and the reason the registry gives, which for a call asking for a wider sandbox
mode says that it runs without isolation.

Live and replayable events are appended to the session log with
`type` values `terminal/approval`, `terminal/decision`, and the legacy
`terminal/question`/`terminal/answer`; each payload carries
`{ "interaction": <snapshot> }`. New user questions emit `interaction/question`,
`interaction/answer` and `interaction/cancelled` from the core service and are
served on `/interactions`.

### Secret answers

The answer of a question with `secret: true` never reaches the model, the session log, the interaction row,
the event stream or the logs. The harness keeps it in memory for that session (core service
`harness-session-secrets`, used by the core tool `ask_user`, and kept here for legacy terminal question rows) and the stored answer is
`{ "selected": [], "secret": true, "variable": "HARNESS_SECRET_1" }`. The other answers of the same form are
stored as given.

- The commands the agent starts in that session (`shell`, `job_create`, `bash_persistent`, `pty`,
  `terminal_create`) receive the variable in their environment, also inside the sandbox runner. Other
  sessions, child sessions, the terminals of the user, hooks and MCP servers do not.
- `secret` and `options` do not go together: the model wrote the labels, so it knows them. Such a question is
  refused.
- A terminal that was already open does not have it. The `bash_persistent` shell starts again in the same
  folder: it loses the variables it had exported, and **the processes it had left in the background end**.
- Every tool result, job output and agent terminal shows `***` in place of the value, of its base64 (also
  inside a longer text, as in a `Basic` header), of its URL encoding and of the forms a shell prints when it
  quotes it. Each line of 8 or more characters of a secret of several lines, such as a private key, is hidden
  alone too. A base64 text whose line break falls inside the secret is not recognised.
- That holds for the whole family of the session (parents, children, forks and rewinds) and until the server
  stops, also when the variable is gone; the last 100 values of a family are hidden. A session of another
  family that reads a file with the value sees it, and after a restart every session does.
- A file that holds the value reads as `***`. `fs_write`, `fs_edit`, `str_replace` and `apply_patch` refuse to
  change such a file with a text that has `***` (`SECRET_MASKED`), because the value would be lost: a command
  that uses the variable changes it. A new file written with `***` gets those three characters. **This protects against accidents, not against a hostile
  command**: one that transforms the value in another way (reverses it, prints it in parts, sends it over
  the network) is not stopped. Where the approval mode asks, the person who approves the command is the
  protection; a mode that runs commands without asking has none.
- An answer of fewer than 4 characters cannot be hidden without damaging every output, so it is not kept:
  the model is told that there is no variable. One with a NUL character or more than 32 KiB is refused (`400`).
- The variable is gone when the server stops, when the session is archived, and after 20 newer ones. It
  is then empty and the model has to ask again.
- Sessions answered before this change keep the value they stored: the log is append-only and is not rewritten.

### Live terminal routes, settings and agent tools

`node-pty` (`^1.1.0`) is an optional peer loaded by a literal dynamic import. When it cannot load
the plugin still registers: `GET /terminal/status` returns `{ available: false, cause, command }`
(`npm install node-pty@^1.1.0` for a missing package, `npm rebuild node-pty` for one that does not
load) and `attach` answers `503`. On a Node that cannot filter WebSocket upgrades (needs
`^22.21.0 || >=24.9.0`) the same route answers `{ available: false, cause }` with no repair command.
The older `/terminal/pty/sessions` routes stay on the pipes.

The live events of a page (`ready`, `replay`, `data`, `exit`, `list`, `settings`) are pieces of the
`Terminal` updates item, whose item is the page client id. `TerminalPlugin` declares
`WEBSOCKET`, `own: true`, so the item travels on a WebSocket of its own, outside the browser's six;
`GET /terminal/live/:client` is gone (`404`).

- `POST /terminal/live/:client/{attach,input,resize,park,close,watch,skip-wait,pin}` — attach
  starts or reuses the shell by tab id (limit `409` `terminal-limit`, missing shell `422` with its
  name, unavailable `503`, unknown workspace `404`); input is serialized raw bytes (`409` after
  exit); resize clamps to `2..1024`; park keeps the process alive; close kills at once; watch sets
  the workspace/session list scope; skip-wait ends agent waits; pin sets `workspace`, `global` or
  `null`.
- `GET /terminal/live/:client/transcript/:id` — the terminal description and its kept transcript,
  read without attaching a page or restarting an ended program; unknown ids answer `404`.
- `GET /terminal/status`, `GET /terminal/settings`, `PUT /terminal/settings` — native backend
  availability, and the persisted `TerminalSettings` row (`shell`, `shellArgs`, `fontFamily`,
  `fontSize` 10..20, `agentTools`, approval fields applied live; the surface switch is
  stored but not rendered in the form). The settings routes keep answering after the plugin is turned off;
  a server that starts with it off does not have them.
- Agent tools `terminal_create`, `terminal_list`, `terminal_send`, `terminal_read`,
  `terminal_wait_for`, `terminal_resize`, `terminal_signal`, `terminal_close` exist only while
  `agentTools` is on; turning it off closes agent terminals. `terminal_create` and
  `terminal_send` require approval and `terminal_create` is confined by the sandbox policy or
  refuses with `SANDBOX_UNAVAILABLE`. A terminal keeps the confinement it was opened with: once
  the sandbox mode of the session changes, `terminal_send` closes it and refuses. Terminals of the agent and ended terminals do not count
  against the per-session limit; archived sessions and plugin disposal close their terminals. The terminal of the bottom
  part of the page belongs to its workspace: it does not count, survives an archived session and ends with its workspace.

### What a shell receives

A terminal of the **user** and a terminal of the **agent** receive the whole server environment
minus the harness's own internal variables: every name starting with `HARNESS_`, every
`GROUP__NAME` configuration group (`PLUGINS__*`, `PERSISTENCE__*`, `TERMINAL__*`, ...), and
`ENCRYPTION_KEY`. The terminal variables `TERM=xterm-256color` and `COLORTERM=truecolor` are
forced. The user's own tokens stay, so `gh` or `npm` work as in any terminal. The only additional
variables an agent terminal receives are the [secret answers](#secret-answers) of its own session;
the editable command environment filter (Settings > General) does not apply to terminal tabs. The
environment of both kinds comes from the host's `BundleContext.commandEnvironment` builders; without
them a terminal fails closed to its explicit terminal variables. Both kinds of shell keep `-l` on POSIX.

This is not an isolation boundary. A shell runs as the server's user, so it can still read what that
user can read, the server's own process environment included.

### Who can start what, and what closing ends

- Attaching to an agent terminal never starts or restarts a process: an ended one shows its
  transcript and its end, and one that is gone answers `404`. The user can type in it, and closing
  its tab ends it; the agent's next call then says the user closed it.
- Attaching from another workspace or session, or to a pinned terminal, joins the running one in its
  own folder. Only the same tab of the same session restarts an unpinned terminal in a new folder.
- A terminal's id and its place under the limit are taken before the shell starts; a close, an
  archive, the agent switch or a plugin stop that arrives during the start ends it.
- A page client has one `Terminal` item; a second stream of the same id replaces the first. The id
  is made per page load from random bytes, so another person cannot name it, and every route asks the
  same token; the entry's door refuses a foreign `Origin` with `403`.
- The program is paused only while every page showing it is behind. A page that takes nothing for 10 s
  is dropped by the entry, and the service's own rule (10 s, or more than 4 MB of output waiting) ends
  its sink while the item stays open; the source connects a new sink and says `changed()`, so the page
  attaches again and receives the replay when it returns.
- Closing waits shortly after the hangup and then kills what is left in the shell's session, so
  `nohup` and `trap '' HUP` children end. A process that made its own session (`setsid`, a daemon)
  is out of reach.

Not covered: Windows and macOS. No child is ended beyond the shell's own process group without
`/proc` (macOS), and on Windows none beyond what the pseudo console ends; the Windows
resize-before-first-output guard and the macOS `spawn-helper` permission repair are absent.
Agent terminals have no limit.

## Terminal UI

`@decaf-ts/harness-terminal/ui` (source in `src/ui`) exports `TerminalComponent`
(`ngx-decaf-harness-terminal`), one terminal tab over the `/terminal/live/:client/...` command routes and the `Terminal` updates item. Its main inputs
are `sessionId`, `workspaceId`, `apiBaseUrl`, `apiToken` and `transport`; the
[component README](src/ui/components/terminal/README.md) lists them and the behaviour. The harness
client compiles it from source; until the ng-packagr build exists, the published
`./ui` subpath carries the shared models and types only: the component, the client and
the transport helpers below are not importable from the installed package yet.

### Right panel tabs

The application spreads `TERMINAL_PANEL_HOOKS` into its `terminal.panel` entry and builds
`DcfHarnessTerminalPanelService` at start. Each pick of the Terminal card opens a tab for a new
shell, named after it and numbered from the second on; the card is off at the server's limit (three by default). Closing a tab ends
the shell; leaving the session or workspace only parks it, and a reload brings back the running
ones the server still holds and an ended one as a read-only transcript, which starts a new shell
only when the person asks. A terminal of the agent gets a tab that follows the server's list; the
user can type in it and closing it ends it. The tab menu pins a terminal to its workspace or
everywhere; elsewhere its tab carries a pin mark and the conversation it comes from.

### Replace the transport

An app with its own PTY backend implements `TerminalPtyTransport` and provides it
for every terminal:

```typescript
import { bootstrapApplication } from "@angular/platform-browser";
import { provideTerminalPtyTransport } from "@decaf-ts/harness-terminal/ui";

// MyPtyTransport implements TerminalPtyTransport: stream, attach, transcript, liveInput, liveResize,
// livePark, liveClose, watch, skipWait, pin, status, getSettings and saveSettings.
bootstrapApplication(App, {
  providers: [provideTerminalPtyTransport(MyPtyTransport)],
});
```

For one terminal only, pass an instance: `<ngx-decaf-harness-terminal [transport]="pty" />`.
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
driving an approval round-trip end to end; question round-trips use the core `/interactions` routes with the plugin off.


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

