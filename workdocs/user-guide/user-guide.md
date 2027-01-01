# with-ai harness — Phase-2 user guide (pre-merge UI reference)

> **Authoritative UI scope (merged refactoring shell).** The merged client
> shell defines only `/login`, `/home`, `/workspace`, `/settings`, and
> `/settings/:plugin` (`src/frontend/src/app/AppRoutes.ts`). Pre-merge pages
> referenced in this historical walkthrough — `/chat`, `/extensions`,
> `/extensions/:extensionId`, `/plugin-demo`, `/projects`, `/workspaces`,
> `/graph`, `/studio/...`, `/usage`, `/routing`, `/evals/...`, `/terminal`,
> `/inbox`, `/audit`, `/creator`, `/plugins`, and plugin-contributed deep-link
> pages — were **not ported** into the merged shell and are **not planned**;
> do not treat the page descriptions, selectors, or screenshots below as
> current routes. Their backend APIs, plugin loader, and model tools remain
> available, and the merged shell composes `/workspace`, `/home`, and
> `/settings` with `@uislot` page models and `@decaf-ts/harness-core/ui/slots`. See
> `workdocs/architecture.md` and `workdocs/5-HowToUse.md` for the current UI.

A guided walkthrough of **every user-visible feature, knob and plugin** in the
pre-merge Phase-2 harness UI. The guide is authored as a runnable Decaf
storyboard (`storyboard.scenario.ts`) and this document is its companion.

- **Live click-by-click guide (generated):** `live/live-guide.md` — produced by
  the live recorder (real backend + live DeepSeek) and **not committed** in this
  tree; run the recorder commands below to regenerate it. It has a table of
  contents, one chapter per story, a generated per-plugin contribution
  catalogue, troubleshooting and known gaps.
- **Committed screenshots:** [`images/`](./images/) (copied from the recorder's
  `live/` output on the last successful live run).
- **Storyboard definition:** [`storyboard.scenario.ts`](./storyboard.scenario.ts)
  — 135 actioned steps across 16 chapters, consumed by
  `@decaf-ts/for-angular/storyboard`.
- **Live recorder:** [`run-guide-recorder.mts`](./run-guide-recorder.mts).
- **Headless companion:** [`run-guide.mts`](./run-guide.mts) +
  [`run-log.md`](./run-log.md) / [`run-log.json`](./run-log.json).

## Regenerate the guide from a live run

The recorder needs a live harness API and any built client. Point
`GUIDE_BASE_URL` at the client and `GUIDE_API_URL` at the API; the recorder then
seeds the guide state (workspace, project, credentials, agents, hierarchy,
workflow, task DAG), disables the dummy plugin, walks every step, draws
the numbered highlight, performs the exact action, and writes
`live/live-guide.md`.

```bash
cd harness
# 1. build the client
( cd src/frontend && npx ng build )
# 2. boot the live API (all plugins, live DeepSeek) on :3191 and the static client on :4498
#    with window.HARNESS_API_BASE_URL=http://127.0.0.1:3191 injected into index.html
# 3. record
GUIDE_BASE_URL=http://127.0.0.1:4498 \
GUIDE_API_URL=http://127.0.0.1:3191 \
npx tsx workdocs/user-guide/run-guide-recorder.mts
```

Latest live run: **133/133 steps across 16 chapters, 0 blocking console
errors** after the SAA-6359 `ch15-control` chapter was added to the scenario
(its screenshots are produced by the next live recorder run; no missing
screenshot files were invented). Serving the client on a different origin than the API used to log
benign `HarnessThemeService` cross-origin stylesheet warnings; `ThemeService`
now fetches a cross-origin theme stylesheet with CORS, validates that text
against the host-token policy before attaching it as a `<style>` element, and
never attaches CSS that fails the fetch or policy, so a compliant creator theme
loads without a cross-origin `cssRules` console error.
The assembled guide is **227 steps across 31 chapters** (121 live recorder +
92 UI/flow + 10 residual + 2 Jira intake + 2 SAA-3953 deliverables/prompt-eval).
A full run is reproducible from a clean RAM boot: `guide-seed.mts` provisions
the workspace, project, credentials, integrations, agents, hierarchy, workflow,
task DAG and board before step 1, and screenshots commit only on success. See
the generated guide's Troubleshooting section.

The deterministic fixture mode (`npx tsx workdocs/user-guide/run-guide-recorder.mts`
with no `GUIDE_BASE_URL`) still works for CI, but its images are **not** the
source of the committed guide.

## Run the storyboard guide

```bash
cd harness
npx tsx workdocs/user-guide/run-guide.mts
```

The command walks the scenario through the real
`StoryboardTutorialEngine` imported from the `for-angular` storyboard module,
copies and validates every screenshot, boots the built client through
the deterministic fixture host, and takes a live smoke capture. It exits `0`
when all steps complete, every image is a non-empty PNG, and the live shell
renders; the latest run is recorded in `run-log.md` and `run-log.json`.

To play the same scenario interactively in the browser, mount the published
component with the exported scenario:

```ts
import { StoryboardTutorialComponent } from "@decaf-ts/for-angular/storyboard";
import { GUIDE_SCENARIO } from "./storyboard.scenario";

// template: <ngx-decaf-storyboard-tutorial [scenario]="GUIDE_SCENARIO" [autoStart]="true" />
```

## First-grade control plugin (harness, `ch15-control`)

Chapter 15 of the storyboard walks the control plugin end to end. The plugin is
first-grade and **OpenSky-independent**: it serves `dcp-1` under `/control/v1`
(`describe`, `query`, `execute`, `batch`, `subscriptions`, `wait`, `jobs`,
`voice/resolve`), registers fixed model meta-tools (`control_describe`,
`control_query`, `control_execute`, `control_batch`, `control_subscribe`,
`control_wait`), and projects slash commands, voice and the storyboard surface
through the same policy and audit envelope.

- **Slash commands:** `/control <surface> <op> [json]` runs any policy-allowed
  surface op directly; curated commands are `/costs`, `/pending`, `/new
  [workspace]` and `/setting <key> <value>`. Their slash-menu entries are
  policy-filtered: a denied op is absent rather than shown as a placeholder.
- **Natural language:** a request such as "show me the costs for project X" is
  answered by the model through the fixed meta-tools (`control_describe` first,
  then query/execute/batch), never by DOM clicks or raw route guessing.
- **Allow/deny:** the default profile allows `tier:read` and safe `tier:app`
  operations; `creator.*` approve/apply/rollback, `workflow.publish`, `os.*`,
  `desktop.input.*`, admin and security settings are denied by default. Policy
  is evaluated server-side on describe, commands, voice and meta-tools and
  re-checked at execution. Protected settings (approval, security, auth,
  credentials, policy, tenant/RLS) are never writable through control.
- **The four board journeys:** `/costs` for project X, `/pending` questions,
  `/new` in workspace Y, and `/setting` Z all work under the default policy.
  Approvals are never answered by control; a human resolves them in the host
  approval surface.
- **Automatic plugin surfaces and UI targets:** when the control plugin is
  enabled, plugin contribution registrations become control surfaces
  automatically. The `ui` surface enumerates live UI targets with
  `ui.targets` (also a query): panels from the side-panel registry,
  pages/routes from the Angular Router, forms with field descriptors and
  schemas, and actions/buttons. Discovery uses the control manifest itself —
  no separate catalogue endpoint — and the surfaces share the same policy,
  approval and audit envelope.
- **Harness core and plugin parity:** user-manipulable harness core and plugin
  controller routes are exposed automatically under their domain/plugin
  surfaces — projects (`project.list/get/create/update/delete`,
  `project.assign-workspace`, `project.clear-workspace`), workspaces
  (`workspace.*` create/update/delete/index/order/activity/picker/session
  archive/pin/read links), full sessions, credentials metadata and effective
  resolution (never secret values), settings, inbox reads, agents/runs, skills,
  providers/AI/budget, plugin management, files/attachments, and plugin
  controllers (terminal, browser, git, memory, hooks, evals, board,
  integrations, hierarchies, runners, jobs, branding, harness-home). Reads are
  policy-read; mutations are guarded `admin` ops requiring host approval.
  Approval answers, protected security/approval settings, credential values and
  the control plugin's own configuration are never control-writable.
- **Form and action control:** `ui.form.fill` writes values into real form
  controls/state, `ui.form.submit` validates and submits through the real
  component/service path returning compact validation errors, and
  `ui.action.trigger` invokes registered actions or clicks registered buttons.
  They run under the same user-authorization, policy and approval pipeline;
  with no UI attached they fail cleanly with `CAPABILITY_UNAVAILABLE`
  `{ reason: "UI_NOT_ATTACHED" }` and no side effects.
- **Voice:** after each transcription the voice plugin calls
  `POST /control/v1/voice/resolve`. A resolved phrase runs deterministically
  on the `voice` channel through the control execute path under policy and
  approval (no model turn); an unresolved transcript keeps dictation
  behavior — inserted at the composer caret and **never auto-sent**.
  Approval requirements and refusals are shown clearly, and the voice-channel
  allowlist stays the narrowest profile.
- **Storyboard adapter:** the `storyboard` control surface is wired to the real
  `@decaf-ts/for-angular/storyboard` engine/service (no bespoke player):
  `storyboard.list/get/start/patch/nav/complete/abort/end/state`, events
  `step.shown`/`step.completed`/`run.finished`, per-control-session run scoping,
  monotonic revisions with CAS `patch`, event cursors, serialized scenarios with
  additive `schemaVersion`, control-backed step actions
  `{type:"control",surface,op,target,args}`, semantic
  `targetRef`/`whitelistRefs`, and explicit `fallback: true` for
  selector/Playwright/screenshot paths. `requireAction` gating and existing
  chaining/rewrite/skip/insert behavior are preserved.
- **Desktop/OS boundary:** the harness control plugin ships no desktop or OS
  surface. Desktop/OS control exists only when the separate OpenSky plugin is
  installed, the deployment is local, the `os`/`desktop` ops are explicitly
  allowlisted, and a live desktop session is present; otherwise calls fail
  closed.
- **UI state ops:** the attached harness UI registers handlers for
  `session.focus`, `panel.open`, `panel.focus` and `route.goto` against the
  real workspace/session/panel/route stores, under the same host auth/session
  and control policy. When no UI is attached these ops fail cleanly with
  `CAPABILITY_UNAVAILABLE` and no side effects.

## Evidence and provenance

Every committed screenshot in [`images/`](./images/) comes from a single **live
run**: `run-guide-recorder.mts` drives the built client (`dist/client2`)
against the real harness API and a live DeepSeek model. The recorder performs
each interaction itself and captures the result, so a step is never illustrated
by a fixture-only image.

The reset that precedes a run makes the same steps repeatable: it disables the
dummy plugin, removes the agents and hierarchies created by the previous run,
rolls back any applied creator request, patches and publishes the slow workflow
prompt, and guarantees the empty workspace and the project/workspace
integration bindings exist. The live run reseeds the project, workspace,
agents, hierarchy, workflow, scoped credentials and tasks it depends on.

`run-guide.mts` then walks the same scenario through the real storyboard engine,
copies `live/` into `images/`, verifies every PNG, and recaptures
`live-smoke.png` to prove the built client still boots.

---

## User stories

These are the user-visible stories the Cordis gap-closure delivery added. Each
story lists **who** it is for, **what** they do, the **entry points** (UI, model
tool, or HTTP), the concrete steps, and the **expected result**. Decisions
referenced as D1–D10 are summarised at the end of this section and originate in
the delivery document plan
(`/SAA/issues/SAA-4800#document-plan`, section "Document plan").

### US-1 — Run a plugin lifecycle without a restart (runtime plugin lifecycle)

**Who / what:** A harness operator (or an agent acting for them) enables,
disables, installs, updates, configures, or removes a plugin while the server
is running.

**Entry points**

- UI (pre-merge only; `/extensions` and `/extensions/:id` were not ported
  into the merged shell — use the model tool or HTTP there): `/extensions` →
  plugin card actions; `/extensions/:id` detail page.
- Model tool: `harness_plugins` with actions
  `list | enable | disable | install | remove | update | update_config`.
- HTTP: `GET /plugins` (status), `POST /plugins/:id/enable`,
  `POST /plugins/:id/disable`, `POST /plugins/:id/config`.

**Steps**

1. Ask the model to call `harness_plugins` with `{ "action": "list" }`. This is
   read-only and is **not** approval-gated.
2. Enable a disabled plugin with `{ "action": "enable", "target": "audit" }`.
   The call requests approval because it crosses the process trust boundary.
3. Disable it again with `{ "action": "disable", "target": "audit" }`.
4. Install a package with `{ "action": "install", "target": "@scope/name" }`
   (local path or npm spec accepted). Installation places files on disk but
   never activates the plugin; call `enable` explicitly.
5. Change runtime settings with
   `{ "action": "update_config", "target": "audit", "config": { ... }, "merge": true }`.
   The config is validated against the plugin's manifest schema and persisted;
   `merge: false` replaces instead of deep-merging.
6. Remove with `{ "action": "remove", "target": "audit" }`.

**Expected result:** `list` shows each plugin's `state` (`active`,
`inactive`, `pending`, `failed`), `compatibility`, `effects`,
`missingDependencies`, `missingServices`, `uninstalled`, `managed`, and
`approvalChannel` (`interactive` when guard mode is `ask` with a configured
human approval handler, otherwise `unavailable`). Enabling activates bundles,
tools, panels, and routes without
restarting the server; disabling unwinds them in reverse dependency order and
reports any `unwindErrors`. Mutating actions require approval; `list` does not.

### US-2 — Let a plugin contribute models and HTTP routes live (plugin-authored models/routes)

**Who / what:** A plugin author ships models and controller routes in a bundle
and expects them to appear, update, and disappear with the plugin lifecycle —
not only when they were registered before the Nest module was built.

**Entry points**

- Plugin bundle `register(ctx)` using the `models` and `controllers`
  capabilities.
- UI (pre-merge only; not ported into the merged shell): plugin-specific
  pages/panels mounted from `/plugins/<path>`.

**Steps**

1. In the bundle, register a model/controller contribution (or a
   `@Controller(...)`-decorated controller through the gateway capability). The
   contribution is stamped with the loader's `pluginId`; a mismatched declared
   identity is rejected with `ContributionOwnershipError`.
2. Enable the plugin. `harness_inspect` with
   `{ "provider": "routes" }` lists the mounted routes.
3. Disable the plugin. The routes unmount and requests to them return `404`.

**Expected result:** Model and controller routes are mounted at runtime through
the gateway (`PluginHttpRegistry`) and removed on disable/uninstall. Plugin
controllers appear outside the static OpenAPI/Swagger document (see Known gaps),
which is a documented limitation rather than a defect.

### US-3 — Compose plugins with explicit dependencies and services (runtime composition)

**Who / what:** A plugin author declares dependencies on other plugins and on
harness services, and expects deterministic ordering and reactive injection.

**Entry points**

- Manifest `decaf.plugin.dependsOn` (semver ranges).
- `register(ctx)` using `ctx.services.provide / resolve / require / replace`,
  `ctx.inject`, `ctx.effect(disposer, options?)`, and `ctx.onConfigChange`.

**Steps**

1. Declare `dependsOn` in the plugin manifest using semver ranges. The loader
   validates the ranges and orders activation topologically; missing
   dependencies surface as `missingDependencies` and leave the plugin
   `pending`.
2. Declare a dependency cycle to see the cycle path reported in the error.
3. Provide a service from one plugin and inject it from another. When the
   provider enables, disables, or replaces the service, dependent plugins
   reactively re-resolve it rather than staying bound to a stale instance.
4. Register cleanup with `ctx.effect(...)`. Disposal runs on disable/remove in
   reverse activation order with a bounded effect-dispose timeout.

**Expected result:** Activation follows deterministic `orderForActivation`
order; stop follows `dependentStopOrder`. Missing services are reported in
`missingServices`; cycles fail loudly with the path. `harness_inspect` with
`{ "provider": "services" }` shows the live service graph.

### US-4 — Creator mode: improve the harness through an LLM-driven pipeline (emphasized)

**Who / what:** A developer or operator asks the running harness to build or
change a plugin in natural language, reviews the plan and diff, approves it,
applies it live, and can roll it back.

**Entry points**

- UI (pre-merge only; `/creator` and `/plugins` pages were not ported into the
  merged shell — use the model tool or HTTP there): `/creator` console
  (request composer, plan/build/diff/preview, approve, apply, rollback, audit,
  diagnostics, and an embedded approval-broker widget for broker-routed
  guarded-tool approvals; when the terminal plugin is enabled, guarded-tool
  approvals appear as approval-kind terminal interactions instead) and the
  `/plugins` page to enable the produced plugin.
- Model tool: `harness_improve` with actions
  `create | plan | build | preview | diff | get | list | audit | cancel`.
- HTTP (`@Controller("creator")`): `GET/POST /creator/requests`,
  `GET/DELETE /creator/requests/:id`,
  `POST /creator/requests/:id/{plan,build,approve,apply,rollback,cancel}`,
  `GET /creator/requests/:id/{preview,diff,audit}`; plus `GET /creator/status`,
  `POST /creator/unlock`, `POST /creator/lock` for the creator gate.

**Steps**

1. Confirm creator mode is unlocked (`GET /creator/status`; the pre-merge
   `/creator` console showed `creator-diagnostics` and any blocking reason, and
   is not ported into the merged shell). `creator-mode` is decoupled from
   source mode per D5.
2. Enter a natural-language request and create it (`POST /creator/requests`).
3. **Plan** the request. Review the planned files, capabilities, scope, and
   permissions; `creator-plan-source-kind` and `creator-policy` show the source
   kind and effective policy.
4. **Build** the preview in the isolated workspace under
   `<HARNESS__HOME>/creator-sandbox` (D7). Build runs declared
   `build`/`typecheck`/`test` scripts inside the confined sandbox with timeouts
   (`BUILD_STEP_TIMEOUT_MS`, `BUILD_TIMEOUT_MS`) and capped output
   (`BUILD_MAX_OUTPUT_BYTES`); dependency installation is off by default
   (`ALLOW_DEPENDENCY_INSTALL=false`, D4). Hashing and policy fail closed:
   symlinks, non-regular entries, and trees or files over the configured caps
   are rejected rather than skipped or truncated, and policy scans every file
   (including unreadable, unsupported/binary, and oversized files).
5. Review **preview** and **diff** (`creator-preview-digest`,
   `creator-preview-source-kind`). Diffs are boot-scope and confined to the
   approved scope; protected seams are never editable (D1). The preview digest
   binds the complete sorted file set, file count, and truncation flag;
   truncated or unhashed previews are rejected rather than approved.
6. **Approve** the request through the creator console or
   `POST /creator/requests/:id/approve`, not the approval broker. Approval is
   human-only (D3): `approve`, `apply`, and `rollback` require a verified human
   credential (`HARNESS__APPROVAL__TOKEN`, `HARNESS__AUTH__TOKEN`,
   `HARNESS__HOST__TOKEN`, or the desktop secret) or a short-lived single-use
   nonce minted by `POST /approvals/session`. The console prompts for a
   credential when needed and sends the session nonce in
   `x-harness-approval-token` on each mutation; a body-supplied `actor` is
   ignored and the recorded actor is server-derived (`HARNESS__APPROVAL__ACTOR`,
   default `human`). Loopback with no configured credential fails closed with
   `401`, while read-only routes stay available. Approval requires an explicit
   boolean and is bound to the stored preview digest (a mismatched supplied
   `previewDigest` returns `409`). Guarded-tool approvals (for example
   `harness_plugins` mutations) are separate: by default they use the approval
   broker (`GET /approvals`, `GET /approvals/:id`,
   `POST /approvals/session`, `POST /approvals/:id`, SSE
   `/sse/approvals/stream`) and the `<ngx-harness-approval-broker>` widget
   embedded in the pre-merge `/creator` console (not ported into the merged
   shell). When the terminal plugin is enabled it replaces the
   guard's approval handler, so guarded-tool approvals use approval-kind
   terminal interactions instead: `GET /terminal/interactions`, answer via
   `POST /terminal/interactions/:id/answer`, and cancel via
   `POST /terminal/interactions/:id/cancel`. Both paths enforce the same
   human-only contract: a static credential in `x-harness-approval-token`
   (or `Authorization: Bearer`), the configured desktop secret in
   `x-harness-desktop-secret`, or a single-use nonce minted by
   `POST /approvals/session` and sent in `x-harness-approval-token`. The
   recorded actor and credential source are server-derived (body-supplied
   identity fields are ignored; an approval answer stores only
   `{ approved: boolean }`). Unauthenticated, invalid, expired, or reused
   credentials return `401` and leave the approval pending; loopback alone is
   not authentication, so a loopback call with no configured credential also
   fails closed with `401`. Approval-kind cancellation follows the same
   authentication rule, while question interactions keep the unauthenticated
   answer/cancel contract. `approvalChannel` from `GET /plugins` remains
   `interactive` when guard mode is `ask` and a human approval handler is
   configured (broker or terminal), otherwise `unavailable`. The
   model-facing `harness_improve` tool has no approve, apply, or rollback
   action and cannot self-approve.
7. **Apply** the request (`creator-apply`). Apply re-verifies the approval
   digest and build tree immediately before installing, rejects extras, missing
   files, symlinks, or content tampering with `CreatorPreviewDigestMismatch`
   (`409`), and hands only an immutable verified copy of the approved regular
   files to the loader. It installs the produced plugin **disabled**; enable it
   with `harness_plugins` (the pre-merge `/plugins` page is not ported into the
   merged shell).
8. Open the new panel/route and verify it works live (no full reload).
9. **Roll back** (`creator-rollback`) to remove the plugin and its
   contributions in one step; `creator-rollback-unavailable` appears when
   rollback is not possible (for example after the request is superseded).
10. Inspect the audit trail (`GET /creator/requests/:id/audit`) or
    `harness_improve { "action": "audit", ... }` at any time.

**Expected result:** The request moves through
request → plan → build → preview/diff → approval → apply → enable, and
rollback removes the plugin, its panel, and its route (a rolled-back route
returns `404`). Creator runs are explicit and request-scoped: no background
improvement loop runs (D2). Creator HTTP routes and generated capabilities are
bounded by the plugin-scoped scope (D1) — logical scope is **not** OS-level
isolation. The optional eval integration is not added (D10).

### US-5 — Inspect the running harness and evaluate changes (inspection & evaluation)

**Who / what:** A user or agent needs a read-only, redacted snapshot of live
state or a bounded query over one provider.

**Entry points**

- Model tool: `harness_inspect` (read-only, no approval). Parameters:
  `provider` = `services | events | plugins | tools | skills | prompts | routes | config | api | all`,
  optional `id`, optional `detail` = `summary | full`.

**Steps**

1. Call `harness_inspect` with no arguments for the full redacted snapshot.
2. Call `harness_inspect` with `{ "provider": "tools", "detail": "summary" }` or
   `{ "provider": "routes", "id": "/runtime-feature/ping" }` for a bounded
   query.
3. Use the snapshot to confirm a plugin's effects, mounted routes, registered
   tools/skills/prompts, or effective config after a change.

**Expected result:** A stable, redacted response; secrets are never returned.
`plugins` provider includes compatibility, pending/failed state, dependency and
service gaps, config, and effects. `harness_improve` covers creator authoring
and preview; evaluations remain the existing evals plugin.

### US-6 — Configure plugins and creator mode (configuration)

**Who / what:** An operator sets plugin modes, roots, allowlists, watcher
behaviour, creator sandbox limits, and approval broker settings through
environment variables and runtime config updates.

**Entry points**

- Environment (`PLUGINS__*`, `CREATOR__CONSOLE__*`, `HARNESS__*`):
  - `PLUGINS__MODE` = `source | npm | auto`, `PLUGINS__ROOTS`,
    `PLUGINS__SOURCE_ROOTS`, `PLUGINS__ENABLED`, `PLUGINS__DISABLED`,
    `PLUGINS__REGISTRIES`;
  - `PLUGINS__WATCH` / `HARNESS__PLUGINS__WATCH` (boolean, off by default) and
    `PLUGINS__WATCH_DEBOUNCE_MS` (default `150`);
  - `CREATOR__CONSOLE__SANDBOX_ROOT` (default `<HARNESS__HOME>/creator-sandbox`),
    `CREATOR__CONSOLE__BUILD_STEP_TIMEOUT_MS` (120000),
    `CREATOR__CONSOLE__BUILD_TIMEOUT_MS` (300000),
    `CREATOR__CONSOLE__BUILD_MAX_OUTPUT_BYTES` (16384),
    `CREATOR__CONSOLE__ALLOW_DEPENDENCY_INSTALL` (false),
    `CREATOR__CONSOLE__MAX_WORKSPACES` (20),
    `CREATOR__CONSOLE__RETAIN_APPLIED_DAYS` (30);
  - `HARNESS__APPROVAL__BROKER`, `HARNESS__APPROVAL__TOKEN`,
    `HARNESS__APPROVAL__ACTOR` (default `human`),
    `HARNESS__APPROVAL__NONCE_TTL_MS` (default `300000`),
    `HARNESS__AUTH__TOKEN`, `HARNESS__HOST__TOKEN`,
    `HARNESS__HOST__DESKTOP_SECRET`, and `HARNESS_PLUGIN_STYLESHEET_ORIGINS`.
- Runtime: `harness_plugins { "action": "update_config", ... }` or
  `POST /plugins/:id/config`.

**Steps**

1. Set the environment variables before boot for boot-time settings (mode,
   roots, watcher, sandbox defaults). Boot-time env is read once at startup.
2. Use `update_config` / `POST /plugins/:id/config` for runtime config changes;
   they merge or replace and persist, and dependents are notified via
   `onConfigChange`.
3. Boot watcher with `PLUGINS__WATCH=true` to live-reload source plugins;
   loader-internal paths (`node_modules`, `upstream`, `module-cache`, backups)
   are ignored.

**Expected result:** Runtime config updates take effect without a restart;
sensitive values are redacted in inspect output. Watcher is opt-in (off by
default). Managed plugin snapshots live under the plugin install root; creator
workspaces live under the creator sandbox root and are reconciled/retained at
boot per D7.

### US-7 — Stay compatible and safe across versions (compatibility & safety)

**Who / what:** An operator upgrades the harness or installs third-party
plugins and needs compatibility checks, trust-boundary approval, effect
unwinding, and a safe creator sandbox.

**Entry points**

- Manifest compatibility:
  `decaf.plugin.compatibility.harness` or `engines.harness`, with
  `apiVersion` `1` or `2`.
- Error codes surfaced in status/errors: `PluginLoadError`, `PluginChannelError`,
  and loader-reported `unwindErrors` / `missingDependencies` / `missingServices`.
- Guarded-tool approvals: the approval broker by default (`GET /approvals`,
  `GET /approvals/:id`, `POST /approvals/session`, `POST /approvals/:id`, SSE
  `/sse/approvals/stream`), or approval-kind terminal interactions when the
  terminal plugin is enabled (`GET /terminal/interactions`,
  `POST /terminal/interactions/:id/{answer,cancel}`); creator
  `approve`/`apply`/`rollback` use
  `POST /creator/requests/:id/approve|apply|rollback`. All three paths require
  a verified human credential (or configured desktop secret) or a single-use
  session nonce, derive the actor server-side, and fail closed with `401` on
  loopback when no credential is configured; approval-kind terminal
  cancellation follows the same rule.
- Creator sandbox policy (`SandboxPolicy`) and confined file scope.

**Steps**

1. Install a plugin whose manifest declares an incompatible
   `compatibility.harness` range or `apiVersion`. Its status reports the
   compatibility failure and it does not activate.
2. Attempt a mutating plugin action; confirm it is approval-gated while `list`
   and `harness_inspect` are not.
3. Enable a plugin that registers effects (intervals/timers/streams). On
   disable, the loader unwinds them and reports `unwindErrors` if any disposer
   fails.
4. Attempt a plugin event dispatch outside its own namespace
   (`plugin:<id>/*`). It fails with `PluginChannelError`; plugins may still
   subscribe (`register`/`on`) to any channel, and the plugin bus hides `clear()`.
5. Run creator builds and confirm network/dependency install is off by default
   and writes stay inside the sandbox scope.

**Expected result:** Incompatible plugins are blocked with a clear status; trust
actions are human-approved; effects and subscriptions are disposed with the
plugin; event channels are namespaced; creator sandbox defaults are the safe
ones (D4, D7). Logical scope is not OS isolation; the sandbox depends on the
deployment environment.

### Delivery decisions (D1–D10)

Full text and rationale live in `/SAA/issues/SAA-4800#document-plan`.

| ID | Decision |
|:--|:--|
| D1 | Plugin-scoped creator MVP with explicit allowed seams; protected seams are never editable. Logical scope is not OS isolation. |
| D2 | Creator improvements are explicit and request-scoped; no background improvement loop. |
| D3 | Approval is human-only; the model cannot self-approve. |
| D4 | Network and dependency installation are off by default (`ALLOW_DEPENDENCY_INSTALL=false`). |
| D5 | Creator mode is decoupled from source mode. |
| D6 | Plugin HTTP uses the gateway (`PluginHttpRegistry`). |
| D7 | Persistent creator workspace under `<HARNESS__HOME>/creator-sandbox` with retention and boot reconciliation. |
| D8 | The dynamic VM runner was intentionally dropped; the optional file watcher is opt-in. |
| D9 | `dependsOn` uses semver and `inject` is reactive. |
| D10 | Creator builds run declared `build`/`typecheck`/`test` scripts in the confined sandbox, and applied plugins are inspectable via `harness_inspect`; optional evals integration was not added. |

---

## Chapter 0 — Initial boot

**Entry:** `npm run start` in `harness/`.

`npm run start` runs the two-process boot: the for-nest API
(`bin/harness.cjs web`) and the Angular client (`ng serve` on `:4210`), with
CORS origins pre-set for `127.0.0.1`/`localhost:4210`.

1. **API and web are up.** `GET /sessions` and `GET /` both answer `200`.
2. **First paint.** The shell (`.harness-shell`) and navigation rail render with
   zero uncaught page errors, zero failed responses and zero console errors.
3. **Navigation.** The pre-merge rail reached settings, plugins/extensions and
   the Phase-2 destinations; in the merged shell the only routes are `/login`,
   `/home`, `/workspace`, `/settings`, and `/settings/:plugin` (the pre-merge
   `/extensions` and other deep-link pages are not ported).
4. **Command palette.** `⌘K`/`Ctrl+K` opens the global palette, which unifies
   navigation and plugin-contributed commands.
5. **Theme switch.** Light/dark is a body attribute
   (`body[data-ds-dark-theme]`); a system-preference mode follows
   `prefers-color-scheme`.
6. **Disabled optional plugins stay silent.** With terminal/files disabled,
   the workspace chat view (pre-merge `/chat`; merged shell `/workspace`)
   issues no request to their endpoints and logs no 404 or placeholder banner.

### First-open flow (no provider configured)

Opening `/` with the `providers` plugin enabled and no configured provider
shows the **Configure your first provider** gate (step 1 of 4) with an inline
`pdm.ai` setup form:

1. **Configure `pdm.ai`.** The form is prefilled with id/label `pdm.ai` and
   base URL `https://router.example.com/v1`; paste the provider's API key
   (accepted once, encrypted server-side and never shown again). Invalid fields
   show inline errors (`aria-invalid`, `role="alert"`). Saving creates the
   provider, sets its default model, and lands on the new-session chat with the
   provider/model chips and a configured notice.
2. **Create a project.** The pre-merge gate linked to `/projects` (not ported
   into the merged shell; use the projects API/plugin); **New project** captures
   name, key, description, default branch, and visibility.
3. **Create a workspace folder.** The pre-merge gate linked to `/workspaces`
   (not ported into the merged shell; `/home` lists workspaces); **New
   workspace** records a real folder path (type it or use the folder browser /
   create-folder controls, which start at the first allowed root and reject
   protected, outside-root, or symlink-escaping paths with `403` errors), a
   title, and an optional project to assign.
4. **Open a session and reference a file with `@`.** Select the workspace, use
   **New session** (or open one from the explorer) to reach the chat view
   scoped to that workspace (pre-merge `/chat`; merged shell `/workspace`),
   expand the file explorer, preview files in place (markdown,
   code/plain text, and raster images; SVG is shown as code/text), and type `@`
   in the composer to pick a workspace file for the prompt. Session-bound tools
   are confined to that workspace folder and fail closed if its binding is
   invalid.

In the pre-merge UI, with a provider configured, opening `/` skipped the gate
and went straight to a new-session chat prefilled with the default
provider/model (the merged shell starts at `/login`; its shell routes are
`/login`, `/home`, `/workspace`, `/settings`, `/settings/:plugin`).

| Step | Screenshot |
|:--|:--|
| Install / configured boot | ![Configured boot](images/boot-published.png) |
| API + web up | ![API and web up](images/boot-api-web-up.png) |
| First paint | ![First paint](images/boot-first-paint.png) |
| Navigation | ![Navigation](images/boot-navigation.png) |
| Command palette | ![Command palette](images/boot-palette.png) |
| Chat with optional plugins disabled | ![Chat, disabled plugins](images/boot-chat-disabled-plugins.png) |

> **Gap — published-registry boot (D-P5 is still open).** `npm run start` boots
> the configured workspace checkout, and the start gate is workspace-aware:
> `npm run check:deps` reports `27 workspace link(s) allowed; one physical copy
> each of 50 @decaf-ts runtime package(s); ignored 2 dev-only nested copy(ies)
> under @decaf-ts/cli` — no duplicate runtime package. The strict
> published-install check (`npm run check:deps:strict`) still requires a
> registry install with no workspace links, and a clean boot from **published
> registry** packages still depends on the ordered CI release plan in SAA-4286
> (stale registry artifacts and the unpublished `harness-evals`). The boot
> chapter is therefore "configured-system boot", not "published-packages boot",
> until those releases land.

---

## Chapter 1 — Chat, navigation and theme (pre-merge UI reference)

> Pre-merge chat route `/chat` was not ported into the merged shell; the merged
> `/workspace` page hosts the workspace chat/composer, sidebar, and right panel.

The chat surface is the calm single-column transcript plus a persistent
inspector.

- **Top bar and sessions sidebar:** breadcrumb, the chat-only sessions context
  sidebar toggle (with truthful `aria-expanded`/`aria-controls`), live cost when
  the usage plugin is active, the always-visible EN/PT language toggle
  (`#harness-language-toggle`), and the command-palette trigger. The sessions
  sidebar opens by mouse or keyboard (`[`), closes via its close button,
  backdrop click, or Escape, and is hidden off the chat route (pre-merge
  `/chat`; not ported into the merged shell); on narrow viewports it is an
  overlay drawer that starts closed.
- **Session header:** inline-editable title, model badge, branch chip, status
  pill, Share, and the **Session context** selector (`No context`, `Project`,
  `Workspace`) that updates the session scope on the server.
- **Transcript:** user/assistant messages, reasoning blocks, tool cards
  (read/edit/search/run/approval), diff cards, artifact cards, citation cards
  and an inline run-graph summary linking to `/graph/:rootTaskId` (pre-merge
  route; not ported into the merged shell).
- **Composer:** multiline, `Shift+Enter` newline, `/` commands, `@` file
  mentions resolved against the session's workspace folder (absolute, traversal,
  and symlink-escape tokens are left as plain text), attachment drop,
  provider/model chips prefilled from the default provider, model selector,
  agent-mode toggle, token/cost estimate, send/stop.
- **Skills bar:** searchable skills; selecting inserts an invocation.
- **Workspace page:** the footer under the composer shows the folder, branch, turns and
  input/output tokens. On a narrow composer the counters and the approval selector show icons
  and values only. Turn marks appear beside the chat after the number of turns set in
  **Settings → Workspace → Turn rail after** (default 5; 0 always). The collapsed sidebar rail
  keeps the logo. A resizable region's border turns primary while you hover, focus or drag its
  handle. The right panel stays at least 300 px wide, and its top bar is as high as the main one.
- **Conversation row menu:** the three-dot menu of a conversation in the side menu offers Open in (New
  window and the installed applications of the open-in-app plugin), Pin/Unpin, Mark as unread/read, Rename,
  Fork, Export, Archive/Unarchive and — only when **Workspace settings → Delete conversations for good** is on —
  Delete. An archived row offers Rename, Export, Unarchive and Delete. Each row draws its one-letter key at
  the end (O, N, P, U, R, F, E, A, D); with the menu open, that letter with no Ctrl, Alt or Meta runs the
  enabled row at the level of the focus (a searchable menu keeps the letter for its field). Delete asks first,
  names the conversation, says it cannot be undone, that its files, attachments and unsent text go with it and
  what stops, starts on Cancel, and a new press (the style of the button changes) stops work that still runs
  before deleting. An unread conversation shows a dot in place of the state while idle and its title in weight;
  opening it marks it as read.
- **Deliverables strip:** files produced in the session.
- **Inspector tabs:** **Run** (default), **Graph**, Files, Usage and Decisions.
  The **Graph** tab, and the toolbar workflow panel and graph link, appear only
  when the session involves workflows or agent teams; a normal conversation
  shows none of them.

![Chat transcript and composer](images/chat-conversation.png)

![Dark theme](images/workspace-dark.png)

---

## Chapter 2 — Workspaces (pre-merge UI reference)

The pre-merge `/workspaces` page was not ported into the merged shell; the
merged `/home` lists workspaces and `/workspace` hosts the workspace surface.
The historical page was the coding surface: file tree, editor, diff review,
checks and branches.

- **Create workspace:** **New workspace** records an absolute folder path (typed
  or chosen through the folder browser, which starts at the first allowed root
  and can create a folder), a title, and an optional project to assign; the
  persistent workspace points at that real folder on disk. Protected locations
  and paths outside the configured allowed roots (including symlink escapes) are
  rejected with `403` errors.
- **Sidebar:** workspace switcher (repo/branch), folder explorer with search,
  changed-files filter, bookmarks.
- **Main:** tabs (file, diff, preview, checks), in-harness previews (rendered
  markdown with unsafe link targets rejected, code/plain text, and raster
  images; SVG is shown as code/text and the raw endpoint rejects non-raster
  types with `415`), breadcrumb path, save/revert, blame link; **New session**
  opens a workspace-scoped chat.
- **Chat sidebar explorer:** opens the session's workspace by default unless you
  closed it before (the preference is remembered per workspace), and previews
  markdown, text, code, and raster images inline; switching or clearing the
  session's workspace detaches the previous workspace attachment. The file tree
  exposes `role="tree"`/`role="treeitem"` semantics (row `aria-level`,
  `aria-expanded`, `aria-selected`) with Arrow/Enter/Space keyboard navigation
  and 24×24 px labelled action targets.
- **Right inspector:** Diff (one file or all), Checks, Related session/task,
  Comments.
- **Bottom dock:** reuses the terminal tabs.
- **File view:** bounded UTF-8 read, line numbers, search-in-file, `@` reference
  insertion.
- **Diff review:** unified/split toggle, accept/reject per file, staged vs
  unstaged, "ask agent to fix" per hunk.
- **Branch/commit:** commit author comes from local Git config only — never
  agent attribution; no auto-commit without approval.

![Workspaces — light](images/workspace-light.png)

![Workspaces — dark](images/workspace-dark.png)

---

## Chapter 3 — Projects (pre-merge UI reference)

The pre-merge `/projects` page was not ported into the merged shell; the
projects API and plugin remain available. In that UI `/projects` was the
isolation and billing unit.

- **Portfolio overview:** KPI strip (active projects, open tasks, spend MTD,
  budget left), project grid, cross-project activity table.
- **New project form:** captures name, key, description, default branch, and
  visibility (`private`, `team`, or `public`).
- **Project card:** workspaces, open tasks, spend/budget, health, paused state.
- **Switcher:** pinned projects first; switching was URL state
  (`/projects/:id/<destination>`, pre-merge route not ported into the merged
  shell) so the current destination survived.
- **Isolation:** workspaces, sessions, tasks, agents, credentials, integrations,
  budgets and board columns are project-scoped.
- **Bulk operations:** pause/resume all runs, archive, export usage, rotate
  project-scoped secrets.
- **Cross-project views:** portfolio spend, all open tasks, needs-attention.
- **Paused projects:** stop new runs but keep history/diffs inspectable;
  resuming is audited.

![Projects portfolio](images/projects.png)

---

## Chapter 4 — Board and Graph (pre-merge UI reference)

> The pre-merge Board and `/graph` pages were not ported into the merged shell;
> the board backend, graph APIs, and `ngx-decaf-graph-canvas` library remain.

### Board

- **Top bar:** project, sprint/filter, assignee agent, source (Jira/GitHub/local),
  cost today, Sync, New task.
- **Columns:** Intake → Planned → In progress → Review → Done (configurable;
  plugins may add source columns).
- **Card:** identifier, priority, source badge, title, agent avatar, elapsed,
  step progress, cost, state pill, blocker count.
- **Drawer:** description, acceptance criteria, assigned agent, decomposed task
  graph, activity timeline, token/cost budget, evidence links,
  approve/retry/cancel.
- **Interaction:** drag-and-drop plus keyboard move for accessibility.
- **Bulk intake:** paste ticket URLs, Jira sync, GitHub import, "Decompose".
  A project-scoped intake (Jira/GitHub) attributes the imported tickets to that
  project, so they appear on the project board instead of arriving unscoped.
- **States:** empty, loading skeleton, error with retry, offline, permission
  denied.

![Board](images/board.png)

### Graph

In the pre-merge UI, `/graph` was a rail destination and `/graph/:rootTaskId`
scoped the canvas to a task's subtree (neither page is ported into the merged
shell). Both mounted the real `ngx-decaf-graph-canvas`
(`GraphCanvas` from `@decaf-ts/for-angular/harness-ui` through the
`pages/graph/graph.page.ts` host), fed by `GET /graph` and cycle-checked through
`POST /graph/validate`. The screen draws the layered task DAG — nodes coloured
by status, solid **decomposes** edges and dashed **depends-on** edges — with an
inspector that opens on node selection and follows an edge to a neighbour, a
**Validate graph** action, and zoom out/reset/in controls. The conversation
run-graph summary's **Open full graph** action lands here too.

![Graph — the live task DAG](images/graph.png)

---

## Chapter 5 — Studio: agents and workflows (pre-merge UI reference)

> The pre-merge Studio pages (`/studio/workflows/:id` and related deep links)
> were not ported into the merged shell; the Studio APIs and plugins remain.

### Agents

- **Library:** reusable agents with avatar, name, one-line role; clone-from-role
  presets.
- **Identity:** name, role, description.
- **Persona/system prompt:** rich text with `{{project}}`, `{{workspace}}`,
  `{{task}}`, `{{plan}}` variables.
- **Model & budget:** primary model, cheap/fallback chain, temperature, max
  tokens, cost cap, on-cap behaviour.
- **Tools & permissions:** per-tool allowlist with per-scope restrictions.
- **Memory scope:** none/session/project/cross-session and context-source policy.
- **Handoff rules:** reviewer, approver, escalation, repeated-failure behaviour.
- **Editor header:** shows the working revision and the published revision
  (`v2 / published v1`) so the draft and the live version are never confused.
- **Test bench:** enter a prompt, run it, and read the resolved provider/model,
  cost, token count and output from the same agent you are editing.
- **Publish:** create/save an agent, optionally exercise it in the bench, then
  **Publish**. A never-published agent reads `draft` in the library; publishing
  creates an immutable revision and the library card plus editor header move to
  `published · vN`. The version list records every published revision with its
  content hash, and workflows pin a version. The publish control is contributed
  by the `harness-studio-agents` plugin and disappears with it.

![Studio — Agents](images/studio-agents.png)

![Studio — Agent create, test bench and publish](images/studio-agent-publish.png)

### Workflows

One canvas; the block mix decides deterministic vs LLM — there is no separate
mode switch.

- **Palette:** Trigger, LLM, Agent, Human approval gate, Deterministic command,
  Branch, Parallel, Merge, Notify.
- **Inspector:** inputs/outputs, model/budget, timeout, retries, exit condition,
  on-failure route; deterministic blocks show `0 tokens · byte-for-byte ·
  audit = command + exit + logs`.
- **Derived badge:** `deterministic · $0 tokens` when no LLM/agent block exists,
  `workflow · per-block budget` otherwise.
- **Validation:** unreachable blocks, missing exits, unbounded loops, missing
  approval before destructive actions. **Save** persists the draft and
  **Publish** creates the version a run pins.
- **Run:** enter an input and **Run**, or open `/studio/workflows/:id` to select
  a workflow and open a run from its history (pre-merge UI route; not ported
  into the merged shell). Each run shows overall status,
  total cost, tokens and start/finish timestamps.
- **Live block states:** the block table marks each node `succeeded`,
  `running`, `awaiting_human`, `failed` or `cancelled` with its tokens and cost;
  the log stream shows per-block output/error and timings.
- **Human gate:** a human-approval block pauses the run as `awaiting_human` and
  offers resume options; choosing one resumes the run from that gate.
- **Pause/cancel caveat:** the pinned workflow contract exposes
  `run`/`runs`/`get`/`resume` only. The view renders `awaiting_human` and
  `cancelled` states and drives resume, but it does not expose standalone
  pause/cancel mutation buttons.
- **Prompt blocks** link to prompt evaluation.

![Studio — Workflows](images/studio-workflows.png)

![Studio — Workflow run, block states, logs and resume](images/studio-workflow-run.png)

---

## Chapter 6 — Extensions, plugin detail and Integrations (pre-merge UI reference)

> **Not ported into the merged shell.** The `/extensions` page,
> `/extensions/:extensionId` detail page, and Integrations UI described below
> were not ported and are not planned. The marketplace, plugin-detail, inbox,
> audit, and integration APIs remain available; the merged shell routes
> `/settings/:plugin` for plugin settings and uses REST APIs or tools for the
> rest.

### Extensions (pre-merge `/extensions`; not ported)

Tabs: **Installed**, **Marketplace**, **Contribution map**, **Integrations**,
**Secrets**, **Skills & tools**.

- Plugin cards own name (visible, not an editable CRUD input), version, state,
  trust model, capability chips, contributed slots, and Configure /
  Enable-Disable / Uninstall / View logs.
- Marketplace adds search, trust/signature badges, versions, changelog and
  requested permissions.
- The contribution map is a live tree of slots and what occupies them.

![Extensions — Marketplace](images/extensions.png)

### Plugin detail (pre-merge `/extensions/:extensionId`; not ported; API is `GET /plugins/:id/detail`)

Tabs: **Readme**, **Configuration**, **Contributions**, **Permissions**,
**Changelog**, **Versions**, **Logs**.

![Plugin detail — Readme](images/plugin-readme.png)

![Plugin detail — Contributions](images/plugin-contributions.png)

![Plugin detail — Info/versions](images/plugin-info.png)

### Integrations

- **Connection:** site URL, account, masked token (scoped secret),
  test-connection health.
- **Scope:** user vs project (project wins for shared boards).
- **Sync rules:** project keys, JQL, direction (two-way/pull/push),
  create-on-new-issue, write-status-back, push evidence as comment.
- **Status mapping:** Jira status → board column → agent action
  (run/pause/stop/archive); unmapped statuses are surfaced.
- **Field mapping:** task field ← provider field.
- **Recent sync:** pull/push/skip rows with reasons.

![Integrations — Jira/GitHub](images/integrations.png)

---

## Chapter 7 — Providers and runners (pre-merge UI reference)

> The pre-merge Providers and Runners pages were not ported into the merged
> shell; the `/ai/providers`, `/ai/routing`, and `/runners` APIs and plugins
> remain.

### Providers

> In the merged shell the Providers settings screen also has a CLIs tab: the
> CLIs installed on this computer (`claude` today) are providers too, each with
> profiles of the user's logins, a model list and a quota read.

- **Provider cards:** connection health, model count, key fingerprint (never the
  key), spend vs provider cap, rate utilization; local providers show VRAM/queue.
- **Model table:** context window, input/output price per 1M tokens, p50 latency,
  usage-limit meter, tags (`cheap`, `fast`, `reasoning`).
- **Routing:** global → agent → block/card, most specific wins; primary + cheap +
  fallback chain; fallback triggers (rate limit, 5xx, timeout, budget, capability)
  recorded on the run.

![Providers — light](images/providers.png)

![Providers — dark](images/providers-dark.png)

### Runners

- **Registry cards:** Native (in-app), opencode, Claude Code, Codex CLI.
- **Card:** version, binary path, workspace, concurrency, approval mode,
  capability chips (`stream`, `tools`, `MCP`, `subagents`, `sandbox`, `hooks`,
  `skills`, `workflows`, `creator`).
- **Health/auth:** "needs auth / sign in required" is a first-class state with a
  fix action.
- **Register runner:** declarative adapter (binary, version command, stream
  parser, capability flags).
- **Routing:** per session/task/block; re-run a task on another runner and compare
  cost/transcript/evidence.

![Runners](images/runners.png)

---

## Chapter 8 — Chat decisions and Usage/cost (pre-merge UI reference)

> The pre-merge `/routing` page was not ported into the merged shell; the
> `/ai/cost`, `/ai/budget`, and `/ai/routing` APIs remain. The Usage pages are
> the `usage` plugin's (`/usage`), and they also read `GET /usage/accounts` —
> what is left at each provider, one reader by host.

### Decisions and rich content

- **Decision card:** question, 2–4 options with consequences and cost/time
  estimates, recommendation, Approve/Discuss/pick; typed record with id, chosen
  option, who and when.
- **Blocking:** human gate or proceed-on-timeout.
- **Rich blocks:** comparison, data table, chart, mini schema/flow graph,
  artifact preview, diff card, timeline, check matrix — each a `chatCard`
  contribution with a text/table fallback.
- **Composer sidecar:** runner + model + approval mode + cost estimate.

![Chat decisions](images/chat-decisions.png)

### Usage and cost

- **Overview:** KPIs (today, month, tokens, cache savings), daily spend with
  budget line, breakdown by project/model/agent, top sessions.
- **Cost attribution:** drill-down project → task → agent → model/runner/provider;
  tokens, retries, cost-per-success, budget.
- **Provider limits** sit beside project spend; `GET /usage/accounts` answers
  the balance and renewal windows each provider's host reports (a CLI that is
  on joins the same list).
- **Budgets:** the pre-merge `/usage` page (not ported into the merged shell)
  loads the persisted company/project budget
  from `GET /ai/budget` and feeds the budget meter, warning/hard-stop amounts,
  and per-provider limits from it. The **Budgets & caps** editor edits the spend
  limit, currency, warning and hard-stop thresholds (percent of the limit), and
  per-provider caps, saves through `PUT /ai/budget`, and re-populates the editor
  and meter from the server's recomputed view. The state badge reports
  `No limit set`, `Within budget`, `Warning threshold reached`, or
  `Hard stop reached` from persisted spend; it is a reporting signal, not a
  model-call gate.
- **Model fallback:** editing the primary/cheap/fallback chain is not duplicated
  on `/usage`; the editor's **Open routing editor** action navigated to `/routing`
  (both pre-merge routes; not ported into the merged shell), the UI-119
  routing/fallback editor.
- **Export:** the accessible export group beside the KPIs downloads the same
  attributed `GET /ai/cost` rows the page aggregates, with billing codes
  preserved.
  - **CSV** (`harness-usage-<timestamp>.csv`): one row per model call with a
    stable header (`provider`, `model`, tokens, cost and attribution ids).
    Cells are formula-neutralized: a value starting with `=`, `+`, `-`, `@`,
    a tab, or a carriage return is prefixed with an apostrophe (and quoted
    when it contains a comma, quote, or newline), so an attribution value
    cannot execute as a spreadsheet formula.
  - **JSON** (`harness-usage-<timestamp>.json`): `rows` plus per-currency
    `totals` and an `exportedAt` timestamp.
  - Export is disabled when there are no rows. The control is contributed by the
    `harness-usage` plugin and disappears with it.

![Usage and cost](images/usage-cost.png)

![Usage — CSV/JSON export](images/usage-export.png)

### UI-124 — Budgets and caps (pre-merge `/usage`; not ported)

The pre-merge `/usage` route composed the cost attribution surface with a **Budgets &
caps** editor; the budget APIs (`GET/PUT /ai/budget`) remain in the merged shell. On load it reads cost rows from `GET /ai/cost` and the effective
budget from `GET /ai/budget`; the page's budget meter, warning/hard-stop
amounts, and per-provider limits are fed from that persisted view rather than a
fixture or hard-coded value. Editing the spend limit, currency, warning and
hard-stop thresholds (percent of the limit), or per-provider caps and choosing
**Save budget** sends `PUT /ai/budget`. The editor disables while saving,
re-populates from the server's recomputed view, and shows **Budget saved**.
Invalid input (limit not positive, currency not three letters, warning above
hard stop, negative cap) shows inline validation and never fires the save. A
load failure shows the error with **Retry**; a save failure shows a save error
instead of a false success. **Open routing editor** navigated to the pre-merge
`/routing` page (not ported into the merged shell; the UI-119 editor) for the
model fallback chain rather than duplicating it here.

| Surface | `data-testid` |
|:--|:--|
| Editor root | `usage-budget-editor` |
| State badge | `usage-budget-state` |
| Threshold summary | `usage-budget-thresholds` |
| Spend limit / currency | `usage-budget-limit`, `usage-budget-currency` |
| Warning / hard-stop percent | `usage-budget-warning`, `usage-budget-hardstop` |
| Per-provider cap row | `usage-budget-cap-<provider>` |
| New provider cap | `usage-budget-new-provider`, `usage-budget-new-cap`, `usage-budget-add-provider` |
| Validation / save error | `usage-budget-validation`, `usage-budget-save-error` |
| Saved / save / reset | `usage-budget-saved`, `usage-budget-save`, `usage-budget-reset` |
| Load error / retry / loading | `usage-budget-error`, `usage-budget-retry`, `usage-budget-loading` |
| Fallback | `usage-fallback-link` |

UI-124 is driven. The live run renders the budget editor with spend limit,
currency, warning/hard-stop thresholds and per-provider caps; the live guide
captures it at steps 192/193 (`guide-192-ui-124-budget-controls.png`,
`guide-193-ui-124-budget-missing.png`), and step 225 shows the persisted budget
feeding the cost meter. `workdocs/screenshots/saa-3803/ui-live-coverage.json`
records the row as `driven` with `saa-3803/UI-124-budget-controls.png`.

![Usage — budget editor](images/usage-budget-editor.png)

![Usage — persisted budget feeds the cost meter](images/usage-budget-meter.png)

---

## Chapter 9 — Evals and prompt evaluation (pre-merge UI reference)

> The pre-merge `/evals/*` pages were not ported into the merged shell; the
> evals plugin and `/evals/*` APIs remain.

### Suite management (pre-merge `/evals`, `/evals/:suiteId`; not ported)

- Suite = target (agent / workflow LLM node / plain prompt) + frozen dataset +
  graders + regression gate.
- Datasets are versioned and frozen; a run pins the revision.
- Server-enforced limits: at most 500 cases per dataset/run, a case's
  input/expected/output capped at 20,000 characters and tags at 50×120, and a
  prompt comparison of at most 20 variants × 5 models under 2,000 provider calls
  and a 2-minute budget. Regex graders cap the pattern at 2,048 characters and
  the tested output at 4,096 characters; unsafe or over-complex patterns are
  rejected, and every test runs in a bounded worker with a 50 ms timeout and is
  graded unsafe if it expires. Over-limit requests are rejected before any model
  call.
- Regression gate: e.g. "block publish if pass-rate drops > 3% vs baseline".
- Triggers: on prompt change and nightly.
- Detail tabs: Overview, Cases, Runs, Datasets, Graders, Settings.

![Evals — suites](images/evals-suites.png)

### Run execution (pre-merge `/evals/runs/:runId`; not ported)

- Live case list (pass/fail/running/queued), per-case trace (input → output →
  grader scores → judge note), run bar (progress, pass counts, spend, model/runner).
- Controls: stop, re-run failed, open the exact model call; budget warning.

![Evals — run](images/evals-run.png)

### Results (pre-merge `/evals/runs/:runId/results`; not ported)

- Headline tiles: pass rate, weighted score, gate PASS/FAIL, cost/run.
- Model/prompt comparison on the same frozen dataset; score trend;
  failures-by-grader; failing cases table.
- Export report; promote a winning configuration.

![Evals — results](images/evals-results.png)

### Prompt evaluation (pre-merge `/evals/prompt`; not ported)

- Entry from the composer "Evaluate" action and from an LLM block inspector, with
  the prompt pre-filled.
- Variants side-by-side with a diff; variant×model table (pass, score, cost/run,
  p50, verdict).
- "Case fixed" and "Where B regressed" panels.
- Promote the winner back to the target and re-run the gating suite.

![Prompt evaluation](images/evals-prompt.png)

> **Fixture note — evals chapter.** The run, results and prompt-evaluation
> captures use the deterministic seeded fixtures (`evals-suite-fixture`,
> `eval-run-fixture`), not a live provider run, so the screens are reproducible
> without spend. The live execution path is guarded by the P6 e2e suite; this
> guide asserts the UI contract, not a live model result.

---

## Chapter 10 — Settings, Terminal, Inbox and Audit (pre-merge UI reference)

> The merged shell routes `/settings` and `/settings/:plugin`. The pre-merge
> `/settings/:section`, `/terminal`, `/terminal/:sessionId`, `/inbox`, and
> `/audit` pages were not ported and are not planned; their APIs and plugins
> remain.

### Settings (merged shell: `/settings`, `/settings/:plugin`; pre-merge `/settings/:section` not ported)

In the pre-merge UI, settings is a standalone page (not a drawer) with a
header, a back link to `/chat` (not ported; the merged shell uses
`/workspace`), and Save/Cancel actions.

- **Models:** the model selector. It reads persisted settings first and falls
  back to the persisted default provider (`GET /providers/default`, then the
  first enabled custom provider) before the catalog default, so with no stale
  settings override it matches the provider/model used by new chat sessions
  (N1).
- **Account and Secrets:** current provider base URL, credential status, last
  updated timestamp, and masked environment/stored secret entries (never raw
  values).
- **General:** permission guard mode, colour scheme, language, and self-update.
- **Plugin-contributed sections:** enabled plugins' settings-section
  contributions mount below the core sections.

![Settings](images/settings.png)

### Terminal (pre-merge `/terminal`, `/terminal/:sessionId`; not ported; API `/terminal/interactions` remains)

- Terminal tabs/sessions, pending approval cards with approve/reject, agent
  questions answered in place, approval timeout and per-tool permissions.
  Approval cards authenticate like the approval broker: approval-kind answers
  and cancels require a verified human credential or single-use nonce
  (`401` on loopback without one), the recorded actor is server-derived, and
  question-kind answers/cancels remain unauthenticated.

![Terminal — approval](images/terminal-approval.png)

![Terminal — question](images/terminal-question.png)

### Inbox and Audit

- **Inbox (pre-merge `/inbox` page; not ported; plugin API `/inbox` remains):**
  approvals, failures, completed runs and mentions; rail unread badge; mark
  read.
- **Audit (pre-merge `/audit` page; not ported; plugin API `/audit` remains):**
  who changed what and when across tasks, budgets, credentials and plugins;
  filter by actor/entity.

![Inbox](images/inbox.png)

![Audit](images/audit.png)

### Sessions sidebar and session panel

- **Sessions context sidebar:** shown only on the chat route (pre-merge
  `/chat`; merged shell `/workspace`) and hidden on other pages, toggled from
  the topbar button or the `[` shortcut; the toggle
  reports truthful `aria-expanded`/`aria-controls`, and the panel closes with
  its close button, the backdrop, or Escape. On narrow viewports it is an
  overlay drawer that starts closed. It lists sessions grouped by recency with
  search, a New session action, the Recoverable group when the auto-resume
  plugin is enabled, and a Plugins link in the footer.
- **Session panel:** the chat toolbar's session panel toggle appears only when
  the session is running or has session state (activity sections or session
  settings), so no idle session panel is shown (N4). When expanded it shows the
  trajectory/statistics, plugin activity sections, and a **Session settings**
  section (`data-testid="session-settings"`) whenever the session has
  project/workspace/task scope or explicit session settings. Only allowlisted
  scalar settings (`label`, `model`, `priority`) and non-secret scope values
  render; secret-bearing keys (including camelCase/embedded-segment matches) and
  secret-like values (PEM blocks, `sk-` prefixes, `KEY=value`, bearer tokens)
  are filtered out, never masked or shown as unknown keys, and the section is
  omitted when the session has none.

![Session panel](images/session-panel.png)

---

## Chapter 11 — Every plugin (pre-merge UI reference)

> **Not ported into the merged shell.** The `/plugins` page and the
> plugin-contributed pages, tabs, and panels listed below were not ported and
> are not planned; their backend endpoints and contribution catalog remain. In
> the merged shell, enable/disable plugins through
> `POST /plugins/:id/enable|disable` or the approval-gated `harness_plugins`
> tool, and configure them under `/settings/:plugin`.

In the pre-merge UI, each plugin was toggled through the **real `/plugins`
switch**. Enabling showed exactly its surfaces and contributions; disabling
removed its route/tab/panel and its backend endpoint **with no placeholder** or
"not enabled" banner, and left other plugins untouched.

| # | Plugin | Adds to the pre-merge UI (not ported) | Backend | Enabled capture |
|--:|:--|:--|:--|:--|
| 1 | `@decaf-ts/harness-board` | Board page, `local` source, `todo` column | `/board`, `/board/sources`, `/tasks` | ![board](images/plugin-board.png) |
| 2 | `@decaf-ts/harness-board-github` | GitHub board source | `/board/sources` | ![board-github](images/plugin-board-github.png) |
| 3 | `@decaf-ts/harness-board-jira` | Jira board source + status mapping | `/board/sources`, `/integrations` | ![board-jira](images/plugin-board-jira.png) |
| 4 | `@decaf-ts/harness-usage` | Usage page + `by-model`/`by-agent` widgets | `/ai/cost` | ![cost](images/plugin-cost.png) |
| 5 | `@decaf-ts/harness-creator` | Creator console + theme | `/creator/requests`, `/creator/status` | ![creator](images/plugin-creator.png) |
| 6 | `@decaf-ts/harness-dummy` | Dummy page + `dummy.ping` dock panel (pre-merge `/plugin-demo`; not ported) | `/dummy/ping` | ![dummy](images/plugin-dummy.png) |
| 7 | `@decaf-ts/harness-evals` | Evals page + prompt evaluation | `/evals` | ![evals](images/plugin-evals.png) |
| 8 | `@decaf-ts/harness-extensions-marketplace` | Extensions/Marketplace tab | `/marketplace/catalog` | ![marketplace](images/plugin-extensions-marketplace.png) |
| 9 | `@decaf-ts/harness-files` | Files settings panel (`files.settings`) | `/files/settings` | ![files](images/plugin-files.png) |
| 10 | `@decaf-ts/harness-genui` | Gen UI settings panel (`genui.settings`) | `/gen-ui/*` | ![gen-ui](images/plugin-gen-ui.png) |
| 11 | `@decaf-ts/harness-inbox` | Inbox page + unread badge | `/inbox`, `/inbox/badge` | ![inbox](images/plugin-inbox.png) |
| 12 | `@decaf-ts/harness-audit` | Audit page + count badge | `/audit`, `/audit/count` | ![audit](images/plugin-audit.png) |
| 13 | `@decaf-ts/harness-memory` | Memory settings panel (`memory.settings`) | `/memory/*` | ![memory](images/plugin-memory.png) |
| 14 | `@decaf-ts/harness-modlens` | Modlens settings panel (`modlens.settings`) | `/modlens/*` | ![modlens](images/plugin-modlens.png) |
| 15 | `@decaf-ts/harness-office` | Office document handlers (no separate surface) | `/office/*` | ![office](images/plugin-office.png) |
| 16 | `@decaf-ts/harness-projects` | Projects page + settings section | `/projects` | ![projects](images/plugin-projects.png) |
| 17 | `@decaf-ts/harness-providers` | Providers page + OpenAI provider | `/ai/providers`, `/ai/routing` | ![providers](images/plugin-providers.png) |
| 18 | `@decaf-ts/harness-runners` | Runners page + 4 runners | `/runners` | ![runners](images/plugin-runners.png) |
| 19 | `@decaf-ts/harness-studio-agents` | Agent library + inspector tab | `/agents` | ![studio-agents](images/plugin-studio-agents.png) |
| 20 | `@decaf-ts/harness-studio-workflows` | Workflow canvas + block inspector | `/workflows` | ![studio-workflows](images/plugin-studio-workflows.png) |
| 21 | `@decaf-ts/harness-terminal` | Terminal page + settings panel | `/terminal/interactions` | ![terminal](images/plugin-terminal.png) |
| 22 | `@decaf-ts/harness-workflow` | Workflow settings panel (`workflow.settings`) | `/workflow/settings` | ![workflow](images/plugin-workflow.png) |
| 23 | `@decaf-ts/harness-workspaces` | Workspaces page + files inspector tab | `/workspaces`, `/workspaces/:id/files/*` | ![workspaces](images/plugin-workspaces.png) |

**Enable / disable procedure (pre-merge UI; the `/plugins` page is not ported)**

The merged shell uses `POST /plugins/:id/enable|disable` or `harness_plugins`
instead of this page. In the pre-merge UI:

1. Open `/plugins` (pre-merge route; not ported into the merged shell).
2. Find the plugin card (`article[data-plugin-name="<package>"]`).
3. Toggle the switch (`button[role="switch"]`); the state persists across reload
   and requires no restart.
4. Confirm its route/tab/panel appears, and its backend endpoint answers.
5. Disable and confirm the route redirects to the chat route (pre-merge
   `/chat`), the tab disappears, the panel unmounts, the endpoint answers
   `404`, and **no placeholder text leaks**.

### Plugin behaviour classes (generated from the live run)

The generated guide's plugin catalogue (from the live run; `live/live-guide.md`
is not committed in this tree) classifies every plugin from the surfaces it
reported during the run, so a reader
can tell what a plugin is responsible for before enabling it:

- **backend-only** — controllers, models, event handlers, tools, prompts, skills
  or board sources with no UI surface: `harness-board-github`,
  `harness-board-jira`, `harness-office`.
- **frontend-only** — pages, panels, board columns, inspector tabs, settings
  sections or widgets with no backend surface: `harness-usage`, `harness-evals`,
  `harness-projects`, `harness-providers`, `harness-studio-agents`,
  `harness-studio-workflows`, `harness-workspaces`.
- **combined** — both, e.g. `harness-board`, `harness-audit`, `harness-creator`,
  `harness-dummy`, `harness-files`, `harness-genui`, `harness-inbox`,
  `harness-memory`, `harness-modlens`, `harness-runners`, `harness-terminal`,
  `harness-workflow`, `harness-extensions-marketplace`.

A disabled plugin reports no contributions, so it belongs to none of these
classes and contributes no row outside the pre-merge `/plugins` page.

---

## Chapter 12 — Dummy plugin: discover → install → enable → use → disable (pre-merge UI reference)

> **Not ported into the merged shell.** The `/extensions` Marketplace,
> `/plugin-demo` dock route, and `/plugins` switch described here were not
> ported and are not planned; use the `harness_plugins` tool or REST APIs (and
> `/settings/:plugin` for plugin settings) in the merged shell.

In the pre-merge UI this was the reference lifecycle every plugin follows.

1. **Discover** the Dummy card in the curated Marketplace (pre-merge
   `/extensions`; not ported into the merged shell; the catalog API is
   `GET /marketplace/catalog`).
2. **Install** hands off to the creator console pre-filled with
   `action=install` and `target=@decaf-ts/harness-dummy` (pre-merge console;
   use the `harness_plugins` tool or `POST /creator/requests` in the merged
   shell).
3. **Enable** the plugin from `/plugins` (pre-merge page; not ported) or with
   `harness_plugins`; the persisted state stays on.
4. **Use** the `dummy.ping` dock panel on the pre-merge `/plugin-demo` route
   (not ported into the merged shell; the shell renders no global dock, so this
   was the only place the dock slot mounted) — "Click me" calls `/dummy/ping`
   and renders `DUMMY PLUGIN OK`.
5. **Disable** — the panel unmounts, the catalog drops `dummy.ping`, and
   `/dummy/ping` returns `404` immediately (no restart, no placeholder).

![Dummy — marketplace](images/dummy-marketplace.png)

![Dummy — install handoff](images/dummy-install.png)

![Dummy — enabled](images/dummy-enabled.png)

![Dummy — ping](images/dummy-ping.png)

![Dummy — disabled](images/dummy-disabled.png)

---

## Chapter 13 — Creator mode: add a feature live (pre-merge UI reference)

> The pre-merge `/creator` console and `/plugins` page were not ported into the
> merged shell and are not planned; the creator HTTP routes,
> `harness_improve`/`harness_plugins` tools, and `/settings/:plugin` remain.
> The steps below are the pre-merge click path; the API/tool contract they
> exercise is current.

Creator mode lets the running program change itself safely: request → plan →
sandboxed build → preview/diff review → human approval → apply → enable →
rollback. It is **explicit and request-scoped** (D2), approval is
**human-only** (D3), dependency installation and network are **off by default**
(D4), and it is **decoupled from source mode** (D5). The full click/story
contract is in [US-4](#us-4--creator-mode-improve-the-harness-through-an-llm-driven-pipeline-emphasized).

1. **Console** (pre-merge `/creator`; not ported into the merged shell): unlock
   if needed (`creator-diagnostics` explained any blocker), then enter a
   natural-language request (`POST /creator/requests`). In the merged shell use
   `GET /creator/status` and `POST /creator/requests`.
2. **Plan** the request (`POST /creator/requests/:id/plan`): review the files,
   capabilities, scope, and permissions; `creator-plan-source-kind` and
   `creator-policy` show the source kind and effective policy.
3. **Build preview** (`POST /creator/requests/:id/build`) in the isolated
   workspace under `<HARNESS__HOME>/creator-sandbox` (D7), bounded by
   `BUILD_STEP_TIMEOUT_MS`, `BUILD_TIMEOUT_MS`, and `BUILD_MAX_OUTPUT_BYTES`.
4. **Preview / diff review** (`GET .../preview`, `GET .../diff`;
   `creator-preview-digest`, `creator-preview-source-kind`), then **Approve**
   (`POST /creator/requests/:id/approve`). Approval is human-only: the console
   authenticates with an approval token, desktop secret, or one-time nonce
   (exchanging a static credential for a single-use `POST /approvals/session`
   token sent as `x-harness-approval-token`), the server derives the actor, and
   the decision is bound to the stored preview digest. The model cannot
   self-approve. Guarded-tool approvals use the approval broker and its
   embedded `<ngx-harness-approval-broker>` widget by default; when the
   terminal plugin is enabled they use approval-kind
   `/terminal/interactions/:id/{answer,cancel}` instead, with the same human
   credential/nonce contract (`401` on loopback without one; question
   interactions remain unauthenticated).
5. **Apply** to the running app (`creator-apply` → `POST .../apply`). Apply
   re-verifies the preview digest and build tree, rejects tampered, extra,
   missing, or symlinked files, installs only an immutable verified copy of the
   approved regular files, and installs the produced plugin **disabled**.
6. **Enable** the new plugin with `harness_plugins` (the pre-merge `/plugins`
   page is not ported into the merged shell).
7. The new **backend route** and **UI panel** mount live through the gateway
   (D6, no full reload).
8. **Roll back** in one click (`creator-rollback` →
   `POST .../rollback`); the plugin card, panel and route are removed and the
   route `404`s. `creator-rollback-unavailable` is shown when rollback is no
   longer possible.
9. Inspect the audit trail (`GET /creator/requests/:id/audit`) or use
   `harness_inspect` for the live state.

The same pipeline is available to the model through `harness_improve`
(`create | plan | build | preview | diff | get | list | audit | cancel`) and to
clients through `@Controller("creator")` HTTP routes.

Worked example from the verified run: `add a plugin called
@decaf-ts/harness-runtime-feature` registers `/runtime-feature/ping` and the
`runtime-feature.ping` panel.

![Creator — console](images/creator-console.png)

![Creator — new feature](images/creator-new-feature.png)

![Creator — live runtime panel](images/creator-runtime-panel.png)

![Creator — rolled back](images/creator-rolled-back.png)

---

## Chapter 14 — with-ai skills: import and navigation (pre-merge UI reference)

- The **with-ai skill catalogue** is gated: skills from `with-ai://` are marked
  with the `with-ai` tag and stay locked until the decryption key is entered.
- The key is kept in memory only and is **never stored**.
- **Unlock** at runtime through the plugins API/tool (the pre-merge plugins
  page is not ported into the merged shell); the imported skills appear in the
  catalogue and can be selected/navigated like any other skill.
- **Lock** again wipes the key and returns to the locked catalogue.

![with-ai skills — locked](images/with-ai-locked.png)

![with-ai skills — unlocked](images/with-ai-unlocked.png)

---

## Chapter 15 — User-visible tasks you can perform (pre-merge UI reference)

> The merged shell's UI is limited to `/login`, `/home`, `/workspace`,
> `/settings`, and `/settings/:plugin`; page tasks below marked with pre-merge
> routes are not available as screens in the merged shell, though their APIs
> and tools remain.

Grouped by surface; in the pre-merge UI every task was exercised by the P6 e2e
matrix or the guide runner.

**Boot and shell**

- Start the app, confirm first paint, navigate every destination, open the
  command palette, switch light/dark, deep-link into a selection.

**Chat**

- Start/rename/pin/search a session; send prompts; use `/` commands and `@` file
  mentions; attach files; switch model/agent mode; read reasoning/tool/diff/
  artifact cards; answer a decision; open the run graph; inspect usage/checks/
  activity; export a transcript.

**Workspaces**

- Switch workspace/branch; browse/search the tree; open and read a file; review a
  diff; accept/reject a hunk; run checks; open the terminal dock; inspect related
  sessions/tasks.

**Projects**

- Create/open a project; switch project while keeping the destination; pause/
  resume; archive; export usage; rotate a project secret; read cross-project
  health.

**Board / Graph**

- Create a task; open the drawer; move a task between columns (drag or keyboard);
  bulk-import tickets; decompose a ticket; approve/retry/cancel a run; inspect
  evidence. Open the pre-merge `/graph` destination (not ported into the merged
  shell) to read the live task DAG with nodes, dependency edges, an inspector
  and zoom.

**Studio**

- Create/clone an agent; edit persona, model/budget, tools, memory, handoffs; run
  it in the test bench; publish a version and read `published · vN`. Compose a
  workflow from the palette; inspect blocks; validate; save and publish; run it,
  read per-block state/cost/logs, and resume a human gate.

**Extensions / plugins**

- Install, configure, enable/disable, uninstall and log any plugin; read its
  Readme/Contributions/Permissions/Changelog/Versions; connect Jira/GitHub and
  map statuses/fields; manage skills/tools/MCP/secrets; unlock with-ai skills.

**Providers / runners**

- Add a provider; inspect models and caps; set routing/fallback; register a
  runner; check auth; re-run a task on another runner.

**Usage / evals**

- Read spend and attribution; set budgets; export the attributed rows as CSV or
  JSON. Create/duplicate an eval suite; freeze a dataset; set a gate;
  run/stop/re-run; compare models/prompts; export results; promote a winner;
  evaluate a prompt from the composer.

**Settings / terminal / inbox / audit**

- Change appearance/language/motion/density; manage members/credentials/
  integrations/budgets; approve/reject in the terminal; answer an agent question;
  clear the inbox; filter the audit trail.

**Creator / dummy**

- Install and enable the dummy plugin and call its panel; add a new feature via
  the creator console, see it live, and roll it back.

---

## Verification

| Check | Result |
|:--|:--|
| Storyboard engine walk | ✅ `completed`, 121/121 steps; assembled guide 227/227 |
| Images | ✅ 121 live PNGs copied into `images/` (227 guide screenshots), all non-empty |
| Live shell smoke (built client + fixture host) | ✅ pre-merge `/chat` shell + composer (merged shell route is `/workspace`) |
| Residual-control journey (P8) | ✅ 6/6 R1–R3 + plugin-absence tests |
| Chapter coverage | 15 scenario chapters (boot → with-ai); 31 assembled guide chapters |
| Plugin coverage | 23/23 first-party plugins |
| Reproduction | `cd harness && GUIDE_API_URL=http://127.0.0.1:3595 npx tsx workdocs/user-guide/guide-seed.mts` then the recorder + builders in README order |

Full log: [`verification.md`](./verification.md) and
[`run-log.md`](./run-log.md).

## Known gaps

1. **Creator apply/rollback is now recorded.** The live guide walks request →
   plan → build preview → approve → apply; approve/apply/rollback require a
   configured human credential or single-use nonce (the console prompts when
   none is configured), apply installs the scaffolded plugin **disabled**, the
   guide enables and uses it, then rolls it back and shows the plugin and its
   contributions are gone. The expanded creator console
   (`creator-diagnostics`, `creator-policy`, human-auth prompt, preview digest,
   rollback-unavailable state) is documented in
   [US-4](#us-4--creator-mode-improve-the-harness-through-an-llm-driven-pipeline-emphasized);
   the committed screenshots predate some of those controls, so re-run the
   recorder (commands above) to refresh them.
2. **Board workflow routing is now recorded.** The live guide routes a task to
   an agent, routes it to a configured workflow, and opens a task chat from the
   board.
3. **Gateway controllers are not in OpenAPI/Swagger.** Model and controller
   routes contributed by plugins are mounted at runtime through
   `PluginHttpRegistry` and work live, but they are deliberately invisible to
   the static API document. Use `harness_inspect` (`provider: "routes"`) or
   `GET /plugins` to enumerate them.
4. **Logical scope is not OS isolation.** Creator sandbox and plugin scope
   limits constrain files, capabilities, and seams inside the harness, but they
   do not provide operating-system process/container isolation. Run untrusted
   third-party plugin code at your own risk; a plugin bundle executes in the
   harness process with the full service graph, environment, and network access.
5. **Dynamic VM runner dropped; watcher is opt-in.** Per D8 the dynamic VM
   runner was intentionally removed. The source file watcher is available but
   off by default (`PLUGINS__WATCH=true` to opt in) and ignores loader-internal
   paths (`node_modules`, `upstream`, `module-cache`, backups).
6. **Exhaustive matrix rows.** The 143 UI rows, 229 routes and 132 plugin
   contributions are enumerated in the P9-V `feature-matrix` (SAA-3632). This
   guide covers the required stories end to end; P9-V maps the remaining rows to
   chapters and will drive any that are still missing.
7. **Published-registry boot (P9-H).** The tree is symlink-free (`npm run
   check:deps`: 0 package symlinks, one physical copy of each of 44 `@decaf-ts`
   packages), but a clean boot from published registry packages still waits on
   the ordered release plan in SAA-4286; this guide ran on the configured
   working tree. The former `/terminal`
   `TypeError: Cannot read properties of undefined (reading 'filter')` was fixed
   by SAA-3819 and no longer appears in the live run-log.
8. **Evidence status for this revision.** The story, configuration, and
   decision documentation above was updated from source and tests; the live
   UI/screenshot capture was **not** re-run during this documentation pass
   (it needs a built client, live API, and live DeepSeek credentials, as shown
   in "Regenerate the guide from a live run"). Existing committed images remain
   from the last successful live run; use that command to refresh them.

Full log: [`verification.md`](./verification.md) and [`run-log.md`](./run-log.md).
