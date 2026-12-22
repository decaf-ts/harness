# Hooks parity — implementation report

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

STATUS: DONE
