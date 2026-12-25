[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-workflow

Rigorous agent workflows for the decaf harness: bundled skill filesystems, model routes, roles, subagents, presets, and read-only mode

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
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-workflow.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

Rigorous agent workflows for the decaf harness: bundled skill filesystems, model routes, roles, subagents, presets, and read-only mode

Harness plugin that ports the audit-required capability surface of the upstream
`dsh-pstack` 0.6.0-rc.2 workflow plugin to the decaf harness. It is **not** a
line-by-line translation: the upstream security audit (`SAA-1886`, commit
`0d26fc4c`) returned **CLEAN** and authorized a capability-surface port only,
with one mandatory exclusion (`pstack/skills/make-bot-ui/`) and the playground
dropped.

The package uses the v2 plugin layout: `src/shared/` holds the decorated models
and pure contracts imported by both sides, `src/backend/` holds the services,
tools, skill provider, controller, and bundle, and `src/ui/` exposes the shared
decorated models to the client contribution plane. The `@panel`-decorated
`WorkflowSettings` model contributes the `workflow.settings` sidebar panel
through loader v2; the imperative registrations remain in `workflowBundle`.
Settings > Workflow draws the stored `WorkflowPreferences` row, declared by
`WorkflowPlugin` in `src/ui/plugin.ts`.

## What it provides

| Upstream seam | decaf implementation |
|:--|:--|
| Three bundled skill filesystems (`dsh-skill-filesystem` rows: generated pstack, vendored cursor-team-kit, authored) | `BundledSkillProvider` instances `workflow-pstack`, `workflow-vendored`, and `workflow-authored` registered with the harness `SkillRegistryService`. All three are read-only static package content under `skills/`; authored skills outrank the generated tree, which outranks the vendored subset. |
| Models route catalogue (`pstack_models` + `src/models/catalogue.ts`) | `pstack_models` tool + `WorkflowCatalogueService` (`harness-workflow-catalogue`), a read-only view of the active harness LLM provider and its configured model. |
| Role catalog/service + `$DSH_HOME/pstack-models.json` (`pstack_roles`, `role-service`, `role-store`) | `pstack_roles` tool + `WorkflowRoleService` (`harness-workflow-roles`) over the persisted `WorkflowRoleConfiguration` model, plus `GET/PUT /workflow/roles`. Retired upstream role keys are dropped silently; unknown roles are rejected. |
| Subagent (one child per call, explicit model route, agent kinds, `maxDepth`, interrupt) | `pstack_subagent` / `pstack_interrupt` + `WorkflowSubagentService` (`harness-workflow-subagents`). Each call creates one durable child session and runs one turn through the harness `AgentLoopService`. Provider must name the active harness provider; `reasoning_effort` is recorded but not applied by the current turn seam. |
| Presets (`cordis.patch.yml` → `dsh-pstack/preset` rows) | `WORKFLOW_AGENT_PRESETS` (`poteto-agent`, `comment-sicko`, `readonly`) registered by the bundle and surfaced through `GET /workflow/presets`; the subagent service applies the matching brief, tool set, and read-only posture. |
| `pstack-readonly` (real sandbox mode) | `WorkflowReadonlyService` (`harness-workflow-readonly`) marks a session read-only, narrows the tool schema offered to the child, and installs a `tools/pre-execute` bail guard that denies `fs_write`, `shell`, and configured write tools with `READONLY_MODE`. Delegation tools are excluded from a read-only child's toolset. |
| `pstack-poteto-toggle` + settings/projection | `WorkflowPotetoService` (`harness-workflow-poteto`) with a persisted global default (`WorkflowPreferences`), explicit per-session switches persisted in a `WorkflowPotetoMode` sidecar row keyed by the durable session id (so a switch survives a restart) with a durable `workflow/poteto/mode` event kept for audit, a session-scoped system-prompt section that injects the bundled `poteto-mode` skill, and `GET/POST /workflow/sessions/:id/poteto`. |

The reusable web component decision: the harness UI is for-angular, and this
port needed no generic reusable component. The poteto toggle and role editor are
exposed as HTTP/settings surfaces for the existing client to consume; no
`for-angular` export was added.

## Activation (allowlist-gated)

The package is a `plugins/*` npm-workspace package. Discovery alone never
activates it:

```bash
# from harness/ — build the plugin first
npm run build
npm run build:plugins

# then boot the web server with the plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-workflow \
HARNESS__GUARD=ask \
node bin/harness.cjs web

# or boot every built plugin from compiled source in place
npm run mmpm
```

The default `source` loading mode reads the built package from
`plugins/workflow` in place; `PLUGINS__MODE=npm` loads npm-installed modules
instead and `PLUGINS__MODE=auto` resolves to `source` when source roots are
configured. See [plugin loading modes](../../workdocs/plugin-loading-modes.md).

`plugins.disabled` wins over the allowlist. Operators can toggle the plugin live
through `POST /plugins/:id/enable` and `POST /plugins/:id/disable`; the skill
providers, tools, read-only guard, prompt section, and controller effects unwind
in reverse. Generated model REST routes only exist for models registered before
boot.

Configuration is read with `Environment.accumulate` under `WORKFLOW__...`:

| Variable | Default | Meaning |
|:--|:--|:--|
| `WORKFLOW__SKILLS__ENABLED` | `true` | Register bundled skill providers. |
| `WORKFLOW__SKILLS__PSTACK` / `__VENDORED` / `__AUTHORED` | `true` | Per-filesystem switches. |
| `WORKFLOW__SKILLS__RANKS__AUTHORED` | `150` | Authored provider precedence (lower wins). |
| `WORKFLOW__SKILLS__RANKS__PSTACK` | `200` | Generated pstack precedence. |
| `WORKFLOW__SKILLS__RANKS__VENDORED` | `250` | Vendored subset precedence. |
| `WORKFLOW__MODELS__ENABLED` | `true` | Register `pstack_models`. |
| `WORKFLOW__ROLES__ENABLED` | `true` | Register `pstack_roles` and the role service. |
| `WORKFLOW__SUBAGENT__ENABLED` | `true` | Register the delegation tools and service. |
| `WORKFLOW__SUBAGENT__MAX_DEPTH` | `2` | Delegation depth cap. |
| `WORKFLOW__SUBAGENT__RESTRICT_MODELS` | `false` | Require child routes to be declared in the role catalog. |
| `WORKFLOW__POTETO__ENABLED` | `true` | Register the poteto settings surface and prompt section. |
| `WORKFLOW__POTETO__DEFAULT_ENABLED` | `false` | Default for sessions without an explicit switch. |
| `WORKFLOW__POTETO__CHECKPOINT__CONTEXT_PERCENT` | `50` | Context-window share that starts a checkpoint cycle. |
| `WORKFLOW__POTETO__CHECKPOINT__TRIGGER_TURNS` | `10` | Turns after which the first checkpoint fires without pressure. |
| `WORKFLOW__POTETO__CHECKPOINT__REPEAT_TURNS` | `10` | Turns between reminders after the first checkpoint. |
| `WORKFLOW__READONLY__ENABLED` | `true` | Install the read-only tool guard. |
| `WORKFLOW__READONLY__WRITE_TOOLS` | empty | Extra write-capable tool names (or hidden aliases), comma-separated. |
| `WORKFLOW__SURFACE__ENABLED` | `true` | Mount `/workflow`. |

## HTTP contract

- `GET /workflow/catalogue?provider=<id>` — live model route catalogue.
- `GET /workflow/roles` — role manifest with configured routes and served
  effort annotations.
- `PUT /workflow/roles/:role` — body `{ "routes": [{ "provider": "…", "model": "…", "reasoningEffort"?: "…" }] }`.
- `GET /workflow/settings` / `PUT /workflow/settings` — partial update of
  `potetoDefault`, `budget`, `restrictSubagentModels`, and `checkpoint`
  (`contextPercent`, `triggerTurns`, `repeatTurns`).
- `GET /workflow/presets` — the three child presets.
- `GET /workflow/sessions/:sessionId/poteto` — session poteto state.
- `POST /workflow/sessions/:sessionId/poteto` — body `{ "enabled": true|false }`.
- `GET /workflow/sessions/:sessionId/checkpoint` — current checkpoint status, or
  `{ status: null }` when the session has not been observed.
- `POST /workflow/sessions/:sessionId/checkpoint/observe` — body
  `{ "turn": n, "pressureTokens"?: n, "contextWindow"?: n }`; advances the state
  machine and reports `remind`.
- `POST /workflow/sessions/:sessionId/checkpoint/reset` — body `{ "turn": n }`;
  restarts the checkpoint epoch after a compaction.

## Poteto checkpoint and config consistency

The checkpoint cadence lives in the persisted `WorkflowPreferences` row (with
`WORKFLOW__POTETO__CHECKPOINT__*` as the seed for a new row) and is served by
`WorkflowPotetoCheckpointService`:

- State is kept per session in memory. The first observation seeds the epoch
  `triggerTurns` back, so a session that joins mid-conversation still reaches its
  first checkpoint on schedule.
- A checkpoint is due when context pressure reaches `contextPercent` of the
  window or `triggerTurns` elapse since the epoch start; afterwards it repeats
  every `repeatTurns`. `POST .../checkpoint/observe` reports `remind` for the
  current turn.
- `POST .../checkpoint/reset` starts a fresh epoch and waits for the next
  context-usage reading, so the first post-compaction turn does not re-arm on
  stale pressure.

**Config write serialization.** `WorkflowPreferencesService.update` runs inside
`withWorkflowConfigLock`, which combines an in-process queue with an exclusive
lock file under the OS temp directory. Concurrent read-modify-write cycles — in
one process or across server processes — cannot interleave, and a lock older
than the stale window is reclaimed; an acquired lock is always removed in a
`finally`.

**Subagent model restriction.** When `restrictSubagentModels` (or
`WORKFLOW__SUBAGENT__RESTRICT_MODELS`) is on, a child delegation route must match
a route declared in the role catalog (`pstack_roles`); an unconfigured route is
rejected before the child session is created. Omitting `provider`/`model`
inherits the parent route and is always allowed. The check is best-effort: a
preferences read failure logs a warning and allows the route rather than
blocking delegation.

## Build

```bash
npm run build:plugins   # from harness/
```

The package declares a v2 manifest
`decaf.plugin = { apiVersion: 2, id: "workflow", entry: "./lib/esm/index.js" }`;
the loader scans `lib/esm/index.js` for decorated contributions and the exported
`workflowBundle`, and resolves it after the built-in profile bundles, but only
when the package name is allowlisted.

## Bundled skill content and provenance

`skills/` is static package data copied from the audited upstream commit
`0d26fc4c`:

- `skills/pstack/` — generated pstack tree (`pstack/skills`), with
  `make-bot-ui/` removed per audit F-1 and the statechart test corpus/evidence
  fixtures removed as non-required dev data. `skills/pstack/docs/harness/dsh.md`
  carries a decaf port note at the top.
- `skills/vendored/` — the vendored cursor-team-kit subset
  (`skills/.agents/skills`).
- `skills/authored/` — the authored project skills (`skills/authored`).
- `skills/skills-lock.json` — upstream integrity manifest, copied unchanged.
- `skills/UPSTREAM-LICENSE` — the upstream MIT license notice.

Dropped with reason: `pstack/skills/make-bot-ui/` (audit F-1 mandatory
exclusion: pipe-to-root-shell instruction), the `playground/` (dev harness), the
runtime-fetched `agent-browser` stub (audit F-2), the statechart test corpus, and
upstream docs/guide images. Upstream is never imported at runtime.

## Verification scope

This port has no test files under `plugins/workflow`; the repository test tree is
`tests/unit` / `tests/integration` (`common/enforce-test-layout`). Tester-owned
suites exercise a real `PluginLoaderService`, a real server boot with the plugin
allowlisted, real skill catalog/load/save round-trips, and the real
role/subagent/read-only paths.


### How to Use

`@decaf-ts/harness-workflow` is a `plugins/*` npm-workspace package. Build it,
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
PLUGINS__ENABLED__0=@decaf-ts/harness-workflow node bin/harness.cjs web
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

This project is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE.md).

By developers, for developers...

