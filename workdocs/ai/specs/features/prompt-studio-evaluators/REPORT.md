# Prompt Studio 5: evaluators of every type — build report

- **Base commit:** d443cb10f (branch `DECAF-895-prompt-studio` worktree `prompt-studio`)
- **Playbook:** feature (approved spec); `workdocs/ai/specs/features/prompt-studio-evaluators/{plan,checks}.md`
- **Skills selected:** `harness-plugin` (plugin backend/frontend contracts, persistence, routes), `harness-ui-components` (new `evaluator-list` and `evaluator-form` folders, names, READMEs, tooltips), `harness-ui` (shared harness components and generated API check), `decaf-angular` (Decaf patterns for components and themes), `decaf-angular-component` (`theme.ts`, `@Dynamic`, `IDecafComponent`, README), `decaf-angular-testing` (component/page specs), `typescript` (typed fixtures and imports), `security-check` (egress guard verification for external evaluators), `skt-code-documenter` (JSDoc on new public symbols).
- **Code index:** `.codegraph/` absent in the worktree; source read directly.
- **Egress fix:** `EGRESS FIX: present` — installed `@decaf-ts/integrations` 1.8.2-8 `assertEgressUrl`/`egressFetchOnce` block private IPv4 inside IPv6 (NAT64 `64:ff9b::/96`, `64:ff9b:1::/48`, compatible, ISATAP, 6to4, Teredo) and `fec0::/10`; verified with a Node probe. `node_modules` not patched.

## Result

All 58 checks C1–C58 pass; BUG-31-12-2026-01 and BUG-31-12-2026-03 moved to
`workdocs/ai/artifacts/.history/` (C52).

- Backend/Core: `EvalService.scoreOutput` seam (+ extracted `judge-score.ts`, judge prompt/parser
  in `judge.ts`), `PromptStudioService` evaluator routes and helpers (`evaluators.ts`,
  `evaluator-types.ts`, `evaluations.ts`, `ExternalEvaluatorClient.ts`), shared `evaluators.ts` and
  contract additions, RunService evaluation run and interrupt, dependencies `yaml` and
  `fast-xml-parser`. Proof: 7 suites, 47 tests pass (C1–C12, C18–C21, C23–C50, C56–C58).
- Frontend: `evaluator-list`, `evaluator-form` (shared `ngx-decaf-harness-modal`), editor
  Evaluators tab and workspace loading, completion-card evaluation status icons with tooltip.
  Proof: component/page specs pass (C13–C17, C22) and whole `tests/unit/structure` passes
  (658 tests; C53–C55).
- Gates: `npm --prefix harness-plugin-sdk run build` (via `build:plugins`), `npx tsc -p tsconfig.json
  --noEmit`, `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`, `npm run build`,
  `npm --prefix plugins/prompt-studio run build`, `npm run build:plugins`, eslint and max-lines
  (0 errors).
- Walk: running app (isolated home, API port 3082, web port 4210, stopped afterwards), Evaluators
  tab: empty explanation, Add New, form save, row appears without reload with count, edit shows
  version + NOT EXECUTED, toggle off sends PATCH enabled.

## Decisions flagged for review

- DECISION FLAGGED FOR REVIEW: evaluator kind id for the displayed "LLM" kind is `"judge"` (door 2
  uses `judge {...}`; the core grader kind stays `"llm-judge"`).
- DECISION FLAGGED FOR REVIEW: `evaluator-list` and `evaluator-form` are plugin components built
  from library controls (`ngx-decaf-button/icon/checkbox/input/select`, `ngx-decaf-harness-modal`)
  rather than model-driven `ngx-decaf-list`/`ngx-decaf-crud-form` renderers (plan Base column).
- DECISION FLAGGED FOR REVIEW: the form uses the shared `ngx-decaf-harness-modal` (plan) instead
  of `ngx-decaf-dialog`, because the copied library API used by the `harness-ui` checker
  (`decaf-angular-ui/api.json`) does not list `ngx-decaf-dialog` and adding it would exceed the
  unknown-tag ceiling.

## Tokens

Input/output token counts: not available (harness exposes none).

## Verification fixes (implementer)

Executed `prompts/prompt-studio-evaluators-fix1.md` against `verification.md` (base
`e7eb71748`, fix commit `f7c882cb3d4321d51c811c82d16747b4014b4aeb`, lint cleanup
`c8100d55c`). All findings F0–F14 are closed; C18, C36, C44 and C58 now prove their claims.

- **Fixes:** F0 per-bound length units (form + draft); F1 Keep editing reopens the form after
  X/Escape/backdrop and preserves typed text; F2 dialog titles translated; F3 `baseUpdatedAt`
  stale `409` on every PATCH with `updatedAt` bumped, form updates both bases and keeps typed
  text; F4 visible switch labels; F5 invalid regex (`error` with `invalid regex`) refused at
  save; F6 concurrent evaluator runs (`Promise.all`) with C18 asserting a fast result while a
  slow judge runs; F7 judge provider/model through the existing chat model picker over configured
  API providers (no CLI/ownTools), under a visible "Provider and model" label; F8 judge data
  markers escaped in `buildJudgePrompt`; F9 `leavePromptStudioGuard` route guard and
  `beforeunload`; F10 create `409` shows the six-evaluator limit message; F11 translated rule keys
  (en/pt) with negated grammar and translated length/time units; F12 C44 check wording adjusted
  (Proof line untouched) and test asserts `CostService.quote` `{ priceKnown: false }` with no
  amount plus stored `priceKnown: false`; F13 C36 adds `localhost` hostname; F14 page spec
  re-reads completion on a `PromptStudio` prompt update.
- **Changed files:** `plugins/prompt-studio/src/backend/services/{PromptStudioService,evaluations,evaluators}.ts`,
  `shared/evaluators.ts`, `ui/components/{completion-card,evaluator-form,evaluator-list}/...`,
  `ui/helpers/evaluators.ts`, `ui/i18n/{en,pt}.json`, `ui/services/leave.guard.ts`,
  `ui/shell.ts`, `ui/{testing/fake-transport,transport/client}.ts`, `src/backend/core/eval/judge.ts`,
  `src/frontend/src/app/AppRoutes.ts`, `src/frontend/src/app/pages/prompt-studio/PromptStudioPage.spec.ts`,
  tests `prompt-studio-{evaluators,external,judge}.test.ts`, `tests/unit/structure/plugin-list.test.ts`,
  `checks.md` (C44 wording), READMEs, `AGENTS.md`, `PARITY.md`.
- **Docs/documented symbols:** READMEs of `evaluator-form`, `evaluator-list`, plugin `README.md`,
  plugin `AGENTS.md`, `PARITY.md`; JSDoc updated on `evaluatorRule`/`EvaluatorRuleTranslator`,
  `patchEvaluator`, `runCompletionEvaluations`, `buildJudgePrompt`,
  `DcfHarnessEvaluatorFormComponent`, `leavePromptStudioGuard`/`registerPromptStudioLeaveHandler`,
  `PromptStudioTransport.patchEvaluator`, fake transport and theme draft types.
- **Proofs:** backend `prompt-studio-evaluators.test.ts`, `prompt-studio-external.test.ts`,
  `prompt-studio-judge.test.ts`, `prompt-studio-evaluator-restart.test.ts` (32 tests pass);
  frontend `evaluator-form` + `evaluator-list` specs (16 pass), `completion-card` + `model-bar`
  (23 pass), `PromptStudioPage` (25 pass), `workspace` + `editor` (74 pass); related core eval
  suites (18 pass); whole `npx vitest run tests/unit/structure` (47 files, 658 tests pass);
  server/app typecheck clean; `npm run lint` 0 errors (41 pre-existing warnings).
- **Real-app walk (isolated home, API 3096, web 4210, stopped afterwards):** all 12 kinds created
  through the form across two prompts (Length mixed units saved intact; Time unit `s`; judge model
  picked from the configured provider's picker); switches show visible labels; discard/delete
  dialog titles translated; Keep editing from X and Escape keeps typed text and the form
  reopens; stale save after another tab changed only the name shows the stale notice and keeps
  typed text, next save succeeds; six-evaluator limit disables Add New; desktop dark and 390 px
  form checked, screenshots deleted.
- **Difficulties/decisions:** C43/C38 depended on sequential checks (slow first evaluator held the
  run while paused); adapted to pause the project while the completion is still generating so
  concurrent evaluators hit the paused gate with zero model/external calls. The judge picker
  reuses `ngx-decaf-harness-chat-model-selector` instead of a new select. C44 check wording was
  aligned with the CostService API (`quote` has no amount; row carries `priceKnown: false`).
  `plugin-list.test.ts` exception `PROMPT_STUDIO_CONTRACT` now also allows the plugin's route
  guard import in `AppRoutes.ts`, mirroring `WORKSPACES_CONTRACT`/`leaveWorkspaceGuard`. Lint
  cleanup commit `c8100d55c` clears pre-existing unused-variable errors in test files.

## Tokens

Input/output token counts: not available (harness exposes none).

## Round 3 fixes (prompt-studio-evaluators-fix3)

- R6 fixed at one place: `plugins/prompt-studio/src/ui/services/field-values.ts`
  (`promptStudioFieldValueRouter`, `PROMPT_STUDIO_FIELD_VALUE_ROUTER`, `SkipSelf` on `Router`)
  registered once in `DcfHarnessPromptStudioWorkspaceComponent.providers`; the library clears
  every field value on `NavigationStart`, so the Prompt Studio subtree sees a Router whose `events`
  omit `NavigationStart` and every field (side menu search, details notes, model bar params,
  editor, datasets, dialogs, evaluator form) stays bound to its draft across a cancelled
  navigation. New spec `ui/services/field-values.spec.ts` asserts notes and a bound input keep
  their values on `NavigationStart`/`NavigationCancel` (fails without the provider: `expected '' to
  be 'Old notes'`) and that the proxy omits only `NavigationStart` and delegates the rest.
- R7 left as the prompt allows: the dropped history entry is Angular Router's default
  `canceledNavigationResolution: "replace"` configured app-wide in `provideDecafRoutes`, router
  behaviour shared by the app, not this branch's guard.
- Docs: workspace README ("Fields and navigation"), plugin `AGENTS.md`; JSDoc on
  `promptStudioFieldValueRouter` and `PROMPT_STUDIO_FIELD_VALUE_ROUTER`.
- Gates: `field-values.spec.ts` 2/2; workspace + details + evaluator-form + PromptStudioPage
  115/115; frontend tsc clean; eslint clean; structure tests 126/126.
- Walk (isolated home, API 3096, web 4210, stopped afterwards): notes saved on Details, dirty
  evaluator form, browser Back, Keep Editing, Discard, Details shows "Keep these notes" and the
  side menu search keeps its text; editing and saving afterwards stores the new text.
- Commits: c40e424c5 (verification.md as received), 3b1edeb5d (fix), docs commit with Closed
  cells. Tokens: not available.
