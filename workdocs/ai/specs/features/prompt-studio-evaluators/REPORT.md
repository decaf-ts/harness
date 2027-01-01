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
