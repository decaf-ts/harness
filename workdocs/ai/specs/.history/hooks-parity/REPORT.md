# Hooks parity report

**Base commit:** b64b185638e153de7521205494e635a5ad761e79

Other tasks commit to this branch: a diff of this task is its own commits plus the paths of
`## Files to change` in `IMPLEMENTER-PROMPT.md`.

## Playbook

`feature`, spec route. The plan and checks existed; this run rebased them and added this report, both
prompts and `evidence/check_structure.py`.

## Approval

- Plan: "commands-parity, hooks-parity, skills-parity e workspace-files-tab-parity pode aprovar" (2026-12-21).
- API part, relayed by the orchestrator: "as que eu aprovei, sim, sao coisas novas". The whole spec is planned
  for delivery; the two groups only order the work.
- Recommended option applied, not individually confirmed: OD-1 (dsh's bridges), OD-2 (7 events), OD-3 (no hooks
  on `command/*`), OD-4 (no editor), OD-5 (main server port), OD-6 (stop cap 3), OD-7 (trust per sha256), OD-8
  (Angular runner globs).

## Decision

**Data shape.** `HookOutput` is a discriminated result (`allow`, `deny`, `ask`, `block`, `none`) that every step
speaks: the codec produces it, one fold merges it, each bridge maps it to its seam. Parsing, matching, codec,
merge, substitution, tool names and settings validation are pure functions in `shared/`. The bridge keeps one
record per session: open turn id, pending context runs, stop count.

**What the code contradicted**, and the shape chosen. Each is needed by an approved criterion.

- `DECISION FLAGGED FOR REVIEW: SessionStart listens to `agent/created` vs `session/created`` - `session/created` is only a registered type, nothing emits it. `agent/created` fires once per session and process, so it runs again on the first turn after a server restart, as in dsh. It also fires for a subagent's session.
- `DECISION FLAGGED FOR REVIEW: UserPromptSubmit runs at `agent/pre-step`, with a new `input` on step 0 (door 8) vs `agent/request`` - at `agent/request` the message is already in the log, so a blocked prompt would reach the model on the next turn. The bridge throws; the turn ends `failed` and the chat shows the reason through the existing failure notice. The blocked text is not in the log, so a page reload does not show it.
- `DECISION FLAGGED FOR REVIEW: the first turn waits for the `SessionStart` hooks, up to their timeout or the turn's cancellation, vs starting without them` - AC 8 wants their context in the next request; a slow hook delays the first answer.
- `DECISION FLAGGED FOR REVIEW: subagent hooks listen to `subagent/descriptor` and `subagent/end` on `session/event` vs `subagent/start`` - that event does not exist.
- `DECISION FLAGGED FOR REVIEW: `PreToolUse` registers its handler and then calls `ctx.tools.configure({}, ctx.context)` vs registering only` - the guard's `allow` ends the `bail` channel, so in mode `auto` a hook would never run for `shell`. `WorkflowReadonlyService.install` has the same precedent.
- `DECISION FLAGGED FOR REVIEW: `ask` calls the configured `approvalHandler` and denies when there is none vs always the broker` - the broker is opt-in. After an approval the guard still runs, so in mode `ask` the user may answer twice for one call; skipping it would let a hook bypass the mode `never` and the read-only guard.
- `DECISION FLAGGED FOR REVIEW: matchers accept the Claude tool names (door 11) vs only the harness names` - question 1 below.
- `DECISION FLAGGED FOR REVIEW: hook context is a `developer/message` event whose message role is `user` (door 12) vs role `developer`` - DeepSeek's API reference does not list `developer`, and `serializeMessage` sends the role as it is. dsh also uses a user message.
- `DECISION FLAGGED FOR REVIEW: the base bundle provides `SubprocessService` as `harness-subprocess` (door 9) vs a runner inside the plugin` - the class exists but nothing creates it and no package export reaches it. Its default timeout is 30 s and it takes the lower of the two limits. The bundle also provides the core redaction: the plugin SDK's `redactSecrets` leaves the key of C31 untouched (tried in this run).
- `DECISION FLAGGED FOR REVIEW: the loop enforces the stop cap with the number the bridge sends vs the bridge counting` - one place counts. The turn's `maxSteps` (8 by default) still ends the turn first when it is lower.
- `DECISION FLAGGED FOR REVIEW: 403 comes from a loopback check on the peer address in each plugin, and in `PluginsController.updateConfig` only for the hooks package, vs `RemoteMethodGuard`` - that guard answers 401 and lets a remote token holder in. Analog: `plugins/open-with/src/backend/loopback.ts`.
- `DECISION FLAGGED FOR REVIEW: the 400 of an invalid setting comes from the manifest JSON schema, tested with the same case table as the shared validator, vs a second validation route` - `updateConfig` validates only the schema.
- `DECISION FLAGGED FOR REVIEW: one narrow public ingress for webhooks (door 10) vs a dedicated listener` - without it the 2 MB JSON parser consumes the body before the signature is checked, and a configured token answers 401 to GitHub. The Host guard stays, so a tunnel must send a `Host` the server accepts; the README says so.
- `DECISION FLAGGED FOR REVIEW: a webhook session runs its turn at once vs only storing the prompt` - dsh submits the prompt to the agent; `runTurn` appends the message itself.
- `DECISION FLAGGED FOR REVIEW: rules register through the service `harness-webhooks` (`register({ id, kind, run })`) vs a new `ctx.webhooks` field` - `BundleContext` is a public contract; plugins already share services by key.
- `DECISION FLAGGED FOR REVIEW: `GET /hooks/sources` also returns `settings`, `workspace` and `commands`, and `GET /webhooks/settings` is new, vs the approved Surface alone` - AC 20 shows the commands and AC 34 the rule ids, and no route carried them. Without `workspace` in the query, a project source has one row per registered workspace.
- `DECISION FLAGGED FOR REVIEW: the `Enable` toggles save the setting and also enable the plugin when it is off vs only the setting` - both packages are off by default and a disabled plugin's routes answer 404. With the plugin off, the section shows its saved configuration from `GET /plugins` over the defaults, never the defaults alone, or saving would erase it.
- `DECISION FLAGGED FOR REVIEW: the settings analog is `HarnessProviderManager`, with its inline remove confirmation, vs the shared modal` - it is the only component-backed settings form with rows, badges, an add form and a removal.

**Security points the build must hold:** `ProcessManager` starts a process with `{ ...process.env, ...env }`. Passing
only the allowlist would hand every provider key to a hook. The env given to it must set every other name of
`process.env` to `undefined`, and C27 proves it with a real child.

## Questions for the owner

1. **Tool names in an existing hook file.** Claude Code calls the shell tool `Bash`; this harness calls it `shell`. The
   default applied accepts both, so a `Bash` guard from an existing file works. It also covers
   background jobs, terminal input and every file of a patch. Accepting only the harness name is the dsh behaviour, and
   such a guard would silently never run.

Known limit, no answer needed: the approval card shows the tool arguments, not the hook's reason. The reason
travels in the request (door 8), but the card is in `src/ui/agent`, outside this plan.

## Throughput

- **Blocking first steps:** none for the orchestrator. Plugins are discovered in `plugins/`; `open-with` works today
  without a `node_modules` link or a lockfile entry, so no install is needed.
- **Independent workstreams:** API-1, API-2 and P1 share no file. After them, P2, P3 and P4 are one lane and P5 another;
  P6 follows P4 because both edit the frontend wiring.
- **Built output:** the plugin integration suites boot `lib/esm`, so `Run integration` starts with `npm run build`.
  It rewrites `lib/`, which the running integration-suites task also reads: do not run both at once.
- **Shared mutable state:** the files under `## Shared files`.
- **Smallest safe decomposition:** one implementer in the order below. A second one may take API-2 and P5.

## Slices

| Group | Slice | Content | Checks | Needs |
| --- | --- | --- | --- | --- |
| API | API-1 | `input` on `agent/pre-step`, stop decision, approval `reason`, `harness-subprocess` and `harness-redaction` | C12 (unit), C41 | - |
| API | API-2 | local-only hooks config route, webhook ingress | C41; C26 and C39 close with P3 and P5 | - |
| client/plugin | P1 | both packages scaffolded; hooks `shared/` | C1, C2, C3, C4, C6, C29, C38 (unit) | - |
| client/plugin | P2 | runner and `HookBridgeService` | C5, C7, C8, C9, C10, C11, C12 (integration), C13, C14, C15, C25, C27, C28, C30, C31, C38 (integration) | API-1, P1 |
| client/plugin | P3 | sources, trust, routes, config schema | C17, C19 (integration), C20 (integration), C21, C22, C26 (hooks routes) | API-2, P2 |
| client/plugin | P4 | hooks settings section and wiring | C16, C18, C19 (fe), C20 (fe), C23, C24 | P3 |
| client/plugin | P5 | webhook runtime, ingress and settings route | C26 (webhook route), C32, C33, C34, C35 (integration), C39 | API-2, P1 |
| client/plugin | P6 | webhook settings section and wiring, docs, `PARITY.md` | C35 (fe), C36, C37, C40 | P4, P5 |

What a client/plugin slice does without the API slices:

| Slice | Without the API part |
| --- | --- |
| P1 | Works; the user sees nothing. |
| P2 | Does not run: the plugin cannot reach the sandboxed runner. With only `harness-subprocess`, tool, session and subagent hooks work; prompt and Stop hooks do not. |
| P3 | Works, except that a remote token holder can still change the hooks settings (AC 25). |
| P4 | Works: the user configures and trusts files, but no hook fires. |
| P5 | Rules and settings work; no GitHub delivery passes, because the body is parsed before the signature check. |
| P6 | Works: the user edits settings that have no effect yet. |

## Shared files

| File | Slice | Also changed by |
| --- | --- | --- |
| `PARITY.md` | P6 | commands-parity (the same row of §1 holds `hook/*` and `command/*`), skills-parity, workspace-files-tab-parity, running tasks |
| `src/frontend/src/assets/i18n/en.json`, `pt.json` | P4, P6 | commands-parity, skills-parity, workspace-files-tab-parity |
| `src/frontend/angular.json`, `src/frontend/tsconfig.spec.json` | P4, P6 | frontend test globs (running), and any spec that adds a component |
| `src/frontend/tsconfig.json`, `src/frontend/src/app/plugins/tsconfig.browser-app.json`, `src/frontend/src/tailwind.css` | P4, P6 | workspace-files-tab-parity, when it wires the `workspaces` plugin `ui/` |
| `src/plugins/builtin/base.bundle.ts` | API-1 | skills-parity, commands-parity (`src/plugins/builtin`) |
| `AGENTS.md`, `README.md`, `package.json` (`build:plugins`), `tests/unit/structure/agents-module-map.test.ts` (it counts 28 plugin folders) | P1 (`AGENTS.md`, the test), P6 | any task that adds a plugin or edits the module map |
| `src/core/agent/AgentLoopService.ts`, `src/core/tools/pipeline.ts`, `src/core/tools/ApprovalBrokerService.ts` | API-1 | none found in the other three plans |
| `src/server/bootstrap.ts`, `src/server/controllers/plugins.controller.ts`, `src/plugins/PluginHttpRegistry.ts` | API-2 | none found in the other three plans |
| `src/frontend/src/app/pages/settings/plugin-settings.registry.ts` | P4, P6 | none found; `settings-menu` and `main` components are being changed now by a settings task |

No overlap: `plugins/browser/**`, `plugins/terminal/**`, `src/ui/**`, `src/frontend/src/app/transport/**`, `global.scss`.

## State entries

`plan.md` `## Differences from the source` says "None" with the four approved departures in prose: the validator accepts the table form
only with an `AD-NNN` of `STATE.md`, which this run could not edit. Once the entries are numbered, the rows can be `y - AD-NNN`.

Proposed for `workdocs/ai/specs/STATE.md`; the orchestrator numbers them.

- Hook configuration is the Claude Code or Codex file, unchanged; the harness has no schema of its own (door 2).
- A project hook file runs only while its sha256 equals the one the user trusted (OD-7, door 3).
- Hooks and webhooks are two packages, both off by default (door 6); webhooks use the main server port (OD-5).
- Forced continuations stop at 3 per turn, editable up to 10 (OD-6), enforced by the loop (doors 4, 8).
- A hook process gets a fixed env allowlist; secret names are refused even when listed (door 5).
- `POST /webhooks/github/<segment>` is the only plugin route without a bearer; its signature authenticates it (door 10).
- Text added by a hook is a `developer/message` event with the wire role `user` (door 12).
- Pending the owner: hook matchers accept the Claude tool names (door 11).

## Baseline gates (this checkout, 2026-12-21)

| Gate | Result | Time |
| --- | --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 | 4 s |
| `tsc` of `tsconfig.app.json`, `tsconfig.spec.json`, `tsconfig.browser-app.json` with `--rootDir .` | exit 0 each | 4 s, 5 s, not timed |
| `npx eslint` on the core and server files of API-1 and API-2 (without the rest of `src/core/tools`) | exit 0 | not timed |
| `Run regression:` of `checks.md` | 28 suites, 302 tests passed | 10 s |
| `Run regserver:` of `checks.md` | 4 suites, 6 tests passed | 7 s |
| `npm run test:frontend -- 'src/app/components/main/*.spec.ts' 'src/app/components/settings-menu/*.spec.ts'` | 1 file, 14 tests passed (`main`) | 21 s |

The commits of other tasks landed during these runs, and the checkout held their uncommitted files. The full suite
was not measured. The unit suites fail under `--preserve-symlinks`, so the two regression lines stay apart.

## Complexity

- Score: 9
- Justification: two new packages, about 70 files, 41 checks and 12 one-way doors; it runs user commands, changes the agent loop and opens a public route.

## Regression test

required: the existing suites of `Run regression:` and `Run regserver:` (C41) guard the agent loop, the tool guard, the approval broker, subprocesses, plugin routes and server authentication, which all have consumers outside this task.

## Tokens

- planner: not available
- implementer: not available


## Implementer completion (2026-12-22)

**What was built.** Hooks parity and inbound webhooks: two new v2 plugins, the
core/server seams they need, local-only settings routes, both settings sections
with their frontend wiring, docs, and tests covering C1-C41.

### Slices and commits

| Slice | Commit | Content |
| --- | --- | --- |
| API-1 | `6560908e` | `agent/turn-stop-decision`, `agent/pre-step` step-0 `input`, `ToolApprovalRequest.reason`; turn-stop unit test |
| API-1 | `84d360d5` | base bundle `harness-subprocess` (sandboxed `SubprocessService`) and `harness-redaction` |
| API-2 | `da31cd73` | `isWebhookIngressRequest` public-route predicate, body-parser/auth exemption, local-only hooks config guard |
| P1 | `2aa8d720` | plugin scaffolds, manifests, shared hook protocol, unit protocol/env/settings tests, structure checker |
| P2 | `04c1b3ac` | hook runner, `HookBridgeService`, trust store, sources loader, hook integration support/tests |
| P3 | `4211074f` | hooks REST controller and trust routes tests |
| P2/P3 extra | `8c6952f2` | C13 subagent hooks, C30 bwrap sandbox, C38 tool-name integration tests |
| P4 | `7548a4c9` | hooks settings component, transport/client, UI specs; shared settings compile fix |
| P5 | `1acf4f7e` | webhook signature/controller/runtime/settings route, webhook unit/integration tests, C26 webhook route |
| P6 | `03092a1b` | webhook settings component, transport/client, UI specs, frontend wiring for both UIs, i18n, docs (`PARITY.md`, README, plugin catalog, `build:plugins`) |
| Spec | (follow-up spec commit) | hooks-parity `checks.md`, `plan.md`, `REPORT.md`, `evidence/IMPLEMENTATION-REPORT.md` |

Note: shared files were edited once while clean and committed together in P6;
P4 and P6 share the frontend wiring files, so the combined wiring commit covers
both UI slices to keep each commit buildable.

### Proofs and gates (real output)

`check_proofs.py hooks-parity --root <scratch copy>`: **63 pass, 0 fail** (final proof run in the scratch copy; exact output:
`Result: 63 pass, 0 fail`, logs in the job temp dir and the gate table below). Individual gates run
per `checks.md`:

| Gate | Result | Evidence |
| --- | --- | --- |
| Build | exit 0 (all 6 `tsc` runs, both plugin builds, eslint list) | `build-gate.log` |
| Run unit | 6 suites, 15 tests passed (1.448 s) | `unit-gate.log` |
| Run integration | 7 suites, 27 tests passed (37.746 s) | `integration-gate.log` |
| Run fe | 4 files, 14 tests passed (3.09 s) | `fe-gate.log` |
| Run regression | 31 suites, 309 tests passed (8.618 s) | `regression-gate.log` |
| Run regserver | 4 suites, 6 tests passed (8.225 s) | `regserver-gate.log` |
| C36 tree | `OK` | `check_structure.py tree` |
| C37 conventions | `OK` | `check_structure.py conventions` |
| C40 list-tests | count = 2 | `ng test ... --list-tests` |

All build/integration/fe/regserver gates were run in a fresh scratch copy
(`mktemp -d` under the job temp dir) with per-entry `node_modules` symlinks and a
synthetic `.env.template`, so `lib/` in the checkout was not rewritten. Run
regression was also executed in the checkout (read-only) and twice in scratch
after copying the documentation files the structure tests read; the same 309
tests passed.

### Changed symbols documented

Added module JSDoc and JSDoc/TSDoc to every new public/protected symbol in
`plugins/hooks/src/{shared,backend,ui}`, `plugins/webhook/src/{shared,backend,ui}`,
the core/server additions (`AgentTurnStopDecision`, `AgentTurnStopPayload`,
`TURN_STOP_DECISION_EVENT`, `DEFAULT_MAX_STOP_CONTINUATIONS`,
`StepPrePayload.input`, `ToolApprovalRequest.reason`, `ApprovalRequest.reason`,
`isWebhookIngressRequest`, `canonicalIngressPath`) and both UI clients/transports.

### Deviations and decisions flagged

- **Webhook default model.** When a rule omits `model`, `WebhookRuntimeService`
  resolves the active default through the host `LlmSelector.resolveSelection()`
  and stores `provider`/`model` on the session before `runTurn` (the loop
  requires a model). This keeps the optional-model contract working; alternative
  was failing the rule when `model` is omitted.
- **Nested add-source form.** The hooks add-source area is a `div` with a
  `type="button"` confirm control, not a nested `<form>`, because the outer form
  owns submit and a nested form submit bubbles to it. Labels, inline validation
  and focus behavior are unchanged.
- **Settings route status codes.** `POST /hooks/trust` forces HTTP 200 through
  `@Res()` as the contract says; `POST /plugins/:id/config` returns Nest's 201
  for a successful config write (existing route contract), and the shared client
  accepts any 2xx.
- **Live scenario step 2/6 limits.** The live server has no built-in webhook
  rule, so scenario 6 live checks cover the enabled route, 202 for a signed
  delivery and 401 for a wrong signature; rule-created session with `source.kind:
  "webhook"` and its turn are proved by integration C34. The live browser cannot
  queue a mock tool call over HTTP, so the `PreToolUse` shell denial and the
  `UserPromptSubmit` block were verified live via the API/hook process (blocked
  turn `turn/end.status=failed` with "no such prompt") and in integration
  C10/C38 with queued mock turns.
- **Scratch harness details.** Scratch gates use a synthetic `.env.template`
  (never reading `.env.*` from the repo) and a git snapshot in the scratch copy;
  neighbor-uncommitted failures were isolated by stopping when a shared file
  was dirty and rerunning after it was clean.
- **Webhooks have no untrusted state**; the hooks screenshot set covers
  defaults, loaded, untrusted, invalid, empty, loading and failed; webhooks cover
  defaults, loaded, invalid, empty, loading and failed (untrusted is not a
  webhook concept).
- **Live screenshot script artifact.** `live-scenario.json` records four
  `keyboard focus after removal` checks as false because the script clicked
  Save after confirming removal before reading `activeElement`; a separate
  focus probe on the same surface shows focus lands on the `hooks-add-source`
  button after confirmation (as implemented in `confirmRemove`).

### Frontend report

**Reference Map (files opened this run):**

- Target: `plugins/hooks/src/ui/components/harness-hooks-settings/harness-hooks-settings.component.html:1`
  and `plugins/webhook/src/ui/components/harness-webhook-settings/harness-webhook-settings.component.html:1`
  (`DcfHarnessHooksSettingsComponent` at `.component.ts:77-95`,
  `DcfHarnessWebhookSettingsComponent` at `.component.ts:62-78`).
- Analog: `src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.html:6`
  (header/add), `:32` (error), `:52` (form), `:69` (input), `:318` (checkbox),
  `:350` (empty), `:506` (inline remove confirmation); `theme.ts` class-map pattern
  (`plugins/hooks/src/ui/components/harness-hooks-settings/theme.ts:1-200`).
- Kit primitives composed: `ngx-decaf-button`, `ngx-decaf-input`,
  `ngx-decaf-checkbox`, `ngx-decaf-select`, `ngx-decaf-text-area`,
  `ngx-decaf-label`, `DcfTranslatePipe` (`harness-hooks-settings.component.html:34,76,87,92`
  and webhook template lines 76,92,126,160,194).
- Styles/tokens: `theme.ts` Tailwind utility maps with paired `dark:` tokens;
  wiring in `src/frontend/tsconfig.json:46-47`, `src/frontend/tsconfig.spec.json:19-32`,
  `src/frontend/src/app/plugins/tsconfig.browser-app.json:20-48`,
  `src/frontend/angular.json:178-179`, `src/frontend/src/tailwind.css:7-8`,
  `src/frontend/src/app/pages/settings/plugin-settings.registry.ts:14-15,96-108`
  and i18n `en.json`/`pt.json` under `settings.hooks` and `settings.webhooks`.
- Repo rules applied: `harness-ui-components`, `harness-plugin`,
  `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-consumer`,
  `decaf-angular-testing`, `harness-ui-components` plugin-owned UI rule.

**Deviations from analog.** The add-source and remove-confirm controls use the
same kit buttons and inline confirmation as the provider manager, but the add
form is not nested inside the outer form (see flagged decision above); webhook
has no rows/badges analog besides the rules list. No new primitive or host
method was added. Both components expose loading/error/empty/success feedback,
keyboard focus restoration after add/trust/removal, and translated status labels.

**Quality checklist.** Decoration: verified (no decorative slop, tokens only).
States and feedback: verified (loading, empty, error+Retry, success, inline
errors, destructive remove confirm). Accessibility: verified in component specs
(labels, `aria-describedby`, alert/status roles, focus management) and inspected
in screenshots; axe not run. Dark mode: verified (`dcf-palette-dark` and dark
colors in screenshots). Responsive 1280/390: verified in screenshots.

**Screenshots.** BEFORE: not available (both sections are new). AFTER files in
`workdocs/ai/specs/features/hooks-parity/evidence/`:
`after-hooks-{defaults,loaded,untrusted,invalid,empty,loading,failed}-{1280,390}-{light,dark}.png`,
`after-webhooks-{defaults,loaded,invalid,empty,loading,failed}-{1280,390}-{light,dark}.png`,
`after-analog-providers-{1280,390}-{light,dark}.png`; keyboard walk and live
checks in `evidence/live-scenario.json`.

### Live scenario result

- Hooks `/settings/hooks`: defaults shown off with user/project sources; enabling
  and saving exposed the project source as `Untrusted` with its command list and
  `Trust this file`; trusting made it `Loaded`; invalid timeout disabled `Save`
  with the inline message; removing both sources showed the empty copy; inline
  removal asked `Remove this hook source?`.
- Keyboard: Tab focusables present; focus landed in the add path input after
  `Add source`, on row Remove after trust, and on `Add source` after removal
  (separate probe).
- Webhooks `/settings/webhooks`: fields and defaults rendered, secret value
  never rendered, invalid path/body disabled `Save`; enable/save succeeded;
  signed live delivery returned 202 with a wrong signature 401.
- Hooks live API: UserPromptSubmit block ended the turn failed with "no such
  prompt"; PreToolUse shell deny is proved by integration C10/C38.

### Tokens

- implementer: not available (token meter not exposed in this harness)
