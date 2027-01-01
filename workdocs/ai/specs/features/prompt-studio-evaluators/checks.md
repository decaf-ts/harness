# Prompt Studio 5: evaluators of every type checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`; `npx eslint src plugins harness-plugin-sdk desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run ps-evaluators: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-evaluators.test.ts --reporter=verbose`
Run ps-eval-restart: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-evaluator-restart.test.ts --reporter=verbose`
Run ps-eval-types: `npx vitest run plugins/prompt-studio/tests/unit/evaluator-types.test.ts --reporter=verbose`
Run eval-seam: `npx vitest run tests/unit/core/eval/eval-score-output.test.ts --reporter=verbose`
Run ps-external: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-external.test.ts --reporter=verbose`
Run ps-judge: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-judge.test.ts --reporter=verbose`
Run evals-judge: `npx vitest run tests/integration/server/evals-judge.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/prompt-studio-evaluators/plan.md`

Each backend test title starts with its check id in brackets (`[C1] ...`); the proof line is that
mark. The backend tests boot the real server and speak HTTP to it; no route guard is tested by
calling it by hand. The Promptmetheus captures are functional reference only (AD-206); no check
compares a screenshot. Frontend proofs run the component or page spec by exit code, as the runner
takes only include globs. Price checks read the model-price contract on master (`CostService.priceFor`:
typed, then built-in, then models.dev catalog; unknown is never 0); price is not implemented here.
58 checks in 6 slices · 4 one-way doors · 0 open.

## Checks

### S1 - managing evaluators

**C1** - `GET /prompt-studio/prompts/:id/evaluators` answers `200` with the evaluators of the prompt in `order`, each with `name`, `description`, `kind`, `enabled` and `order`, and `200` with `[]` when it has none (Surface, AC 4)
Proof: run ps-evaluators | ✓ [C1]

**C2** - `GET /prompt-studio/prompts/:id/evaluators` answers `404` for an unknown prompt id (Surface)
Proof: run ps-evaluators | ✓ [C2]

**C3** - `POST /prompt-studio/prompts/:id/evaluators` answers `201` with the evaluator stored under the prompt of the path, its `config` stored as version 1 of that evaluator (Surface, AC 2)
Proof: run ps-evaluators | ✓ [C3]

**C4** - `POST /prompt-studio/prompts/:id/evaluators` and `PATCH /prompt-studio/evaluators/:id` answer `400` and store nothing for a `kind` not among the twelve offered (Code included), a missing or non-string `name`, a non-string `description`, or a `config` that does not match its kind's union: one invalid sample per kind (text, length, number, regex, schema, judge, boolean, json, format, time, cost, external with `timeoutSeconds` outside 1 to 30) (Surface, door 2, validation)
Proof: run ps-evaluators | ✓ [C4]

**C5** - `POST /prompt-studio/prompts/:id/evaluators` and `PATCH /prompt-studio/evaluators/:id` answer `400` and store nothing for a regex pattern longer than 2048 characters or unsafe by the core guard, with the guard's reason (`regex pattern exceeds 2048 characters`; `regex pattern is unsafe` for `(a+)+$` naming the guard cause) (AC 8)
Proof: run ps-evaluators | ✓ [C5]

**C6** - `POST /prompt-studio/prompts/:id/evaluators` and `PATCH /prompt-studio/evaluators/:id` answer `400` and store nothing when a judge evaluator names no configured provider and model, and accept it when both are configured (AC 9)
Proof: run ps-evaluators | ✓ [C6]

**C7** - `POST /prompt-studio/prompts/:id/evaluators` answers `404` for an unknown prompt id (Surface)
Proof: run ps-evaluators | ✓ [C7]

**C8** - `POST /prompt-studio/prompts/:id/evaluators` answers `409` when the prompt already has 6 evaluators, storing nothing, and accepts a new one after one is deleted (AC 3, Surface)
Proof: run ps-evaluators | ✓ [C8]

**C9** - `PATCH /prompt-studio/evaluators/:id` answers `200` updating `name`, `description` and `enabled`; changing the `config` of a version with `usedAt` creates version `number + 1` and leaves the old version's body unchanged, changing the `config` of an unused head updates it in place, and stored evaluation results keep their old `versionId` (AC 6, Surface)
Proof: run ps-evaluators | ✓ [C9]

**C10** - `PATCH /prompt-studio/evaluators/:id` answers `404` for an unknown id (Surface)
Proof: run ps-evaluators | ✓ [C10]

**C11** - `DELETE /prompt-studio/evaluators/:id` answers `204` and removes the evaluator; `GET /prompt-studio/completions/:id` keeps the evaluation result with its status and the deleted evaluator's name (AC 7, Surface)
Proof: run ps-evaluators | ✓ [C11]

**C12** - `DELETE /prompt-studio/evaluators/:id` answers `404` for an unknown id (Surface)
Proof: run ps-evaluators | ✓ [C12]

**C13** - With the Evaluators tab empty the list explains what evaluators do and offers "Add New", which opens the evaluator form (AC 1)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'` | ✓ [C13]

**C14** - The evaluator form asks name, type and description; its type picker offers exactly Length, Regex, Boolean, Text, Number, JSON, Format, LLM, Time, External, Schema and Cost and no Code, and choosing each of the twelve types shows only that type's fields (AC 2, AC 28)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'` | ✓ [C14]

**C15** - For each of the twelve kinds the evaluator list row shows its type icon, name, "(vN)", a one-line rule in words, description and an on/off switch whose toggle sends `PATCH` with `enabled` (AC 4)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'` | ✓ [C15]

**C16** - Opening an evaluator for edit shows its version "(vN)" and "EXECUTED" or "NOT EXECUTED" (AC 5)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'` | ✓ [C16]

**C17** - The prompt page's Evaluators tab draws `ngx-decaf-harness-evaluator-list` and "Add New" opens `ngx-decaf-harness-evaluator-form`; a saved evaluator appears in the list without a reload (AC 1, AC 2)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | ✓ [C17]

### S2 - running and showing

**C18** - When a completion reaches `done`, `PromptRunService` sets one `running` result per enabled evaluator of the prompt before each finishes, and each finishes on its own with its own `passed`, `failed` or `error` status (AC 10)
Proof: run ps-evaluators | ✓ [C18]

**C19** - A disabled evaluator is not run on a new completion and no result is stored for it (AC 11)
Proof: run ps-evaluators | ✓ [C19]

**C20** - A check that cannot run answers status `error`, never `failed`: a time check with no stored `durationMs` and a cost check with unknown price both answer `error` with a reason (AC 13)
Proof: run ps-eval-types | ✓ [C20]

**C21** - A server start sets every evaluation result left `running` to `error` with reason "interrupted" (AC 14)
Proof: run ps-eval-restart | ✓ [C21]

**C22** - Each completion card shows one status icon per evaluation result; pointing at or focusing it shows type, name, rule, "PASSED", "FAILED" or "ERROR" and the reason (AC 12)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'` | ✓ [C22]

### S3 - the rules of each type

**C23** - A text check applies `mode` (`contains`, `equals`, `startsWith`, `endsWith`) to the whole output with `caseSensitive` and `negate`: `not contains —` on an output holding `—` fails, `equals "SPAM"` case sensitive on `"spam"` fails, and each mode passes on its matching case (AC 15)
Proof: run ps-eval-types | ✓ [C23]

**C24** - A length check compares each bound in its own unit (`tokens`, `chars`, `words`), splitting words on white space and counting tokens with `estimateContent`: more than 5 chars and less than 7 words on `"hello world"` passes, exact 2 words passes, and a bound equal at the border fails for a strict operator (AC 16)
Proof: run ps-eval-types | ✓ [C24]

**C25** - A number check first requires the trimmed output to be one number with `.` as decimal mark, then applies `value` or `min`/`max`: `"3.2"` with `>= 3.14` and `< 99` passes, `"about 4"` fails with reason containing `not a number`, and `"3,2"` fails with `not a number` (AC 17)
Proof: run ps-eval-types | ✓ [C25]

**C26** - A regex check uses the core bounded worker and a time out returns status `error` (AC 18)
Proof: run eval-seam | ✓ [C26]

**C27** - A schema check passes only when the output parses as a JSON object holding every key in `requiredKeys`: every key present passes, a missing key fails, and a JSON array or non-JSON output fails (AC 19)
Proof: run eval-seam | ✓ [C27]

**C28** - A boolean check requires the trimmed output to be `true` or `false`, ignoring case, and to equal `expected` when set: `"True"` with no expected passes, `"true."` fails, and `"false"` with expected true fails (AC 29)
Proof: run ps-eval-types | ✓ [C28]

**C29** - A JSON check passes only when the whole trimmed output parses as JSON with the chosen root type (`any`, `object`, `array`): an object with root `object` passes and the same object inside a Markdown code fence fails (AC 30)
Proof: run ps-eval-types | ✓ [C29]

**C30** - A format check passes only when the whole trimmed output is valid in the chosen format (`yaml`, `xml`, `email`, `url`, `uuid`, `date`): a parsing YAML or XML document, one email address, one `http` or `https` URL, one UUID and one existing `YYYY-MM-DD` date pass; `2026-02-30` as date fails and an unclosed XML tag fails (AC 31)
Proof: run ps-eval-types | ✓ [C30]

**C31** - A time check compares the completion's `durationMs` with the bounds in `ms` or `s`: 1.2 s against `max < 2 s` passes and no stored duration answers `error` (AC 32)
Proof: run ps-eval-types | ✓ [C31]

**C32** - A cost check compares the completion's stored cost with the maximum in the evaluator's currency: 0.004 USD against `max <= 0.01 USD` passes, a cost in another currency answers `error` with no conversion, and `priceKnown: false` answers `error` (AC 39)
Proof: run ps-eval-types | ✓ [C32]

**C33** - With a model priced through `POST /providers` (typed `inputPerMillion: 2`, `outputPerMillion: 8`, `currency: "USD"`) the completion's stored cost uses the typed price ahead of the built-in price of the same model, and the cost check compares that stored cost; with the typed price cleared the built-in price is used, and with no typed, built-in or catalog price the completion stores `priceKnown: false` with no amount and the cost check is `error`, never 0 (AC 39, price)
Proof: run ps-evaluators | ✓ [C33]

### S4 - the external evaluator

**C34** - An external check sends `POST <url>` with `Content-Type: application/json` and body `{ version: 1, output, variables, sent }` and takes `passed`, `score` and `reason` from a `200` answer `{ passed, score?, reason? }`: `passed: true` stores status `passed` and `passed: false` stores status `failed`, with the answer's score and reason (AC 33, door 3)
Proof: run ps-external | ✓ [C34]

**C35** - Saving an external evaluator answers `400` and stores nothing for a URL that is not `http` or `https` (`ftp://`, `file://`), holds credentials (`https://user:pass@host/x`), or names a blocked address (`127.0.0.1`, `169.254.169.254`) with the operator switch unset; with `DECAF_EGRESS_ALLOW_PRIVATE_HOSTS` set a loopback URL is accepted (AC 34)
Proof: run ps-external | ✓ [C35]

**C36** - At run time a host that resolves to a private, loopback, link-local or reserved address receives zero requests and the result is `error`; with `DECAF_EGRESS_ALLOW_PRIVATE_HOSTS` set (read through `allowPrivateEgressFromEnvironment`) the same host is called and answers the result (AC 35)
Proof: run ps-external | ✓ [C36]

**C37** - An external answer that is a redirect (not followed: the redirect target receives zero requests), not `200`, over 64 kB, later than `timeoutSeconds`, or of another shape (not JSON, or `passed` not a boolean) gives result status `error` (AC 36)
Proof: run ps-external | ✓ [C37]

**C38** - When the request body would pass 1 MB, or the project is paused, no request is sent and the result is `error` (AC 37)
Proof: run ps-external | ✓ [C38]

**C39** - The external request carries no key, token, cookie or stored header of the harness: with a server token and a provider key configured, the received headers hold no `authorization`, `cookie`, `x-api-key` or harness-stored header, and the body holds only `version`, `output`, `variables` and `sent` (AC 38)
Proof: run ps-external | ✓ [C39]

### S5 - the LLM judge

**C40** - A judge check sends the rubric with criterion and weight, the sent messages and the output, each marked as data to be judged, to the judge's configured provider and model (AC 20)
Proof: run ps-judge | ✓ [C40]

**C41** - When the judge answer parses with a score from 1 to 5 for every criterion the check computes the weighted mean and passes when it is at least the threshold, keeping the rationale as the reason: criteria (score 4 weight 1) and (score 2 weight 3) give mean 2.5, pass at threshold 2.5 and fail at threshold 2.6, with stored score `(2.5 - 1) / 4 = 0.375` (AC 21, door 1)
Proof: run ps-judge | ✓ [C41]

**C42** - A judge answer that does not parse, misses a criterion, scores outside 1 to 5, or a judge call that fails answers result status `error` (AC 22)
Proof: run ps-judge | ✓ [C42]

**C43** - When the project is paused, a budget limit stops, or a budget limit only asks, the judge makes zero model calls and the result is `error` with that gate reason, asked through `LlmCallGate` (AC 23)
Proof: run ps-judge | ✓ [C43]

**C44** - A judge call that returns usage records its cost through `CostService.record` under the project, apart from the completion's own cost: the completion keeps its own cost and a separate cost row with the same `projectId` and another id holds the judge cost, priced by `priceFor` with the typed price ahead of the built-in one, the built-in one when no typed price exists, and `priceKnown: false` with no amount (never 0) when no typed, built-in or catalog price exists (AC 24, price)
Proof: run ps-judge | ✓ [C44]

**C45** - A harness eval suite using the `llm-judge` grader scores through the same `scoreOutput` seam with the configured provider, model, rubric and threshold, and its run passes or fails by the judge result (AC 25)
Proof: run evals-judge | ✓ [C45]

**C46** - A suite already stored with a `custom` grader keeps that stored kind, and running it reports its case as not passed with a reason naming `custom` (Changes underneath)
Proof: run evals-judge | ✓ [C46]

**C47** - When an eval run names a provider and model, the call is made to that provider's address with that model, and the default provider receives no call (AC 26)
Proof: run evals-judge | ✓ [C47]

**C48** - Creating an eval suite with a `custom` grader is refused with `400` and stores no suite (AC 27)
Proof: run evals-judge | ✓ [C48]

### S6 - core scoring seam, dependencies, authorization and also part of done

**C49** - `EvalService.scoreOutput(grader, actual, expected, context?, ...args)` is public and reached by `Service.get("harness-evals")`, answers `{ score, passed, status, reason? }` with `status` passed, failed or error, and scores `exact`, `contains`, `regex` and `schema` as 1 passed or 0 failed, with an executor failure as `error` (door 1)
Proof: run eval-seam | ✓ [C49]

**C50** - `grade` keeps its weighted average over `score`, counts an `error` grader as not passed with score 0, and puts `error:` before the reason; a judge grader's score is `(mean - 1) / 4` (door 1)
Proof: run eval-seam | ✓ [C50]

**C51** - `yaml` and `fast-xml-parser` are in `plugins/prompt-studio/package.json` `dependencies`, and the packed desktop server lock carries both (`node_modules/yaml` and `node_modules/fast-xml-parser` in `desktop/server/package-lock.json`) (door 4)
Proof: `grep -q '"yaml"' plugins/prompt-studio/package.json && grep -q '"fast-xml-parser"' plugins/prompt-studio/package.json && grep -q '"node_modules/yaml"' desktop/server/package-lock.json && grep -q '"node_modules/fast-xml-parser"' desktop/server/package-lock.json`

**C52** - `BUG-31-12-2026-01-llm-judge-grader-fails-every-case.md` and `BUG-31-12-2026-03-eval-run-ignores-requested-provider.md` live in `workdocs/ai/artifacts/.history/` and no longer in `workdocs/ai/artifacts/` (Also part of done: closed bugs)
Proof: `test -s workdocs/ai/artifacts/.history/BUG-31-12-2026-01-llm-judge-grader-fails-every-case.md && test -s workdocs/ai/artifacts/.history/BUG-31-12-2026-03-eval-run-ignores-requested-provider.md && test ! -e workdocs/ai/artifacts/BUG-31-12-2026-01-llm-judge-grader-fails-every-case.md && test ! -e workdocs/ai/artifacts/BUG-31-12-2026-03-eval-run-ignores-requested-provider.md`

**C53** - Every new Prompt Studio evaluator text key exists in both `plugins/prompt-studio/src/ui/i18n/en.json` and `pt.json` with a non-empty value (Also part of done: en and pt texts)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts` | ✓ [C53]

**C54** - The `evaluator-list` and `evaluator-form` components have a `README.md`, the plugin README names them, and `PARITY.md` records the Prompt Studio 5 evaluator types and scoring seam (Also part of done)
Proof: `test -s plugins/prompt-studio/src/ui/components/evaluator-list/README.md && test -s plugins/prompt-studio/src/ui/components/evaluator-form/README.md && grep -q "evaluator" plugins/prompt-studio/README.md && grep -q "scoreOutput" PARITY.md` | ✓ [C54]

**C55** - Every new component, panel, layout and tag keeps the plugin structure contract: plugin README, `AGENTS.md`, component READMEs, texts and the plugin list (Also part of done: structure test)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts` | ✓ [C55]

**C56** - Every route of the Surface answers `401` with no session: `GET /prompt-studio/prompts/:id/evaluators`, `POST /prompt-studio/prompts/:id/evaluators`, `PATCH /prompt-studio/evaluators/:id`, `DELETE /prompt-studio/evaluators/:id` (Surface, authorization)
Proof: run ps-evaluators | ✓ [C56]

**C57** - Every route of C56 answers `403` to an admitted `limited` remote device (Surface, authorization)
Proof: run ps-evaluators | ✓ [C57]

**C58** - When an evaluation result becomes `running` or finishes `passed`, `failed` or `error`, update source `PromptStudio` publishes `changed()` with no piece on the prompt's item, and the open page re-reads the completion without a reload (Shape, AC 10)
Proof: run ps-evaluators | ✓ [C58]

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /prompt-studio/prompts/:id/evaluators` statuses (4) | 200 C1 · 401 C56 · 403 C57 · 404 C2 | - |
| `POST /prompt-studio/prompts/:id/evaluators` statuses (6) | 201 C3 · 400 C4, C5, C6 · 401 C56 · 403 C57 · 404 C7 · 409 C8 | - |
| `PATCH /prompt-studio/evaluators/:id` statuses (5) | 200 C9 · 400 C4, C5, C6 · 401 C56 · 403 C57 · 404 C10 | - |
| `DELETE /prompt-studio/evaluators/:id` statuses (4) | 204 C11 · 401 C56 · 403 C57 · 404 C12 | - |
| one-way doors (4) | 1 C49, C50 · 2 C4 · 3 C34 · 4 C51 | - |
| evaluator picker types (12) | Length C14 · Regex C14 · Boolean C14 · Text C14 · Number C14 · JSON C14 · Format C14 · LLM C14 · Time C14 · External C14 · Schema C14 · Cost C14 | - |
| invalid config sample per kind (12) | text C4 · length C4 · number C4 · regex C4 · schema C4 · judge C4 · boolean C4 · json C4 · format C4 · time C4 · cost C4 · external C4 | - |
| evaluator type rules (12) | Length C24 · Regex C26 · Boolean C28 · Text C23 · Number C25 · JSON C29 · Format C30 · LLM C41 · Time C31 · External C34 · Schema C27 · Cost C32 | - |
| text modes (4) | contains C23 · equals C23 · startsWith C23 · endsWith C23 | - |
| text modifiers (2) | caseSensitive C23 · negate C23 | - |
| length units (3) | tokens C24 · chars C24 · words C24 | - |
| format choices (6) | yaml C30 · xml C30 · email C30 · url C30 · uuid C30 · date C30 | - |
| result statuses (3) | passed C18 · failed C18 · error C18 | - |
| evaluation transitions (5) | running->passed C18 · running->failed C18 · running->error C18 · disabled C19 · running->error interrupted C21 | - |
| evaluator execution states (2) | EXECUTED C16 · NOT EXECUTED C16 | - |
| external save refusals (3) | not http/https C35 · credentials C35 · blocked address C35 | - |
| external run-time address classes (4) | private C36 · loopback C36 · link-local C36 · reserved C36 | - |
| external answer failures (5) | redirect C37 · non-200 C37 · over 64 kB C37 · timeout C37 · bad shape C37 | - |
| external request guards (2) | body over 1 MB C38 · paused project C38 | - |
| judge failure causes (4) | unparseable C42 · missing criterion C42 · out-of-range score C42 · call fails C42 | - |
| judge gate refusals (2) | paused project C43 · budget stop C43 | - |
| price-dependent checks (2) | cost evaluator C33 · judge cost C44 | - |
| parser dependencies (2) | yaml C51 · fast-xml-parser C51 | - |
| closed bugs (2) | BUG-01 C52 · BUG-03 C52 | - |
| texts languages (2) | en C53 · pt C53 | - |
| docs and structure (3) | component READMEs C54 · PARITY.md C54 · structure test C55 | - |
| request authorization (2) | no session C56 · limited device C57 | - |

## Swept

- validation: C4, C5, C6, C8, C35
- failure modes: C37, C38, C42, C43
- idempotency: C9
- authorization: C56, C57
- concurrency: existing - spec 1 queue proof serializes prompt, item and evaluator saves with version marking
- data lifecycle: C9, C11, C21
- dependency failure: C37, C38, C42, C43
- state transitions: C18, C19, C21
- observability: C58

## Handoff

- **Settled mid-build:** none
**Dispatched:** claudep implementer ps-s5-build (Build); independent Verifier (with real-app walk)
- **Boundary:** nothing closed
- **Abandoned:** none
- **Walked:** Evaluators tab in the running app (isolated home, `/studio/prompts`, prompt "Prompt 1"): empty state shows the explanation and Add New; Add New opens "Add evaluator"; saving a Regex evaluator "Starts with yes" closes the modal and the row appears without reload ("Starts with yes Version (v1) Regex matches /^yes/"), tab count becomes "Evaluators (1)"; editing shows "Version (v1)" and "NOT EXECUTED"; the switcher turns it off (`PATCH enabled`) and the row stays. Light theme only; no screenshot is used by any check (AD-206).
