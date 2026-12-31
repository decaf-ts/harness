# Prompt Studio 5 of 7: evaluators of every type

**Approved**: 2026-12-31 - user: "Ajuste isso no plano e tá aprovado."

## Problem

Every answer is checked by reading it. In the harness the grader kind `llm-judge` is accepted and
always scores 0 (`src/backend/core/eval/EvalService.ts:1157`, BUG-31-12-2026-01), and an eval run
records the requested provider but never passes it to the model (`EvalService.ts:831`, `:1077`,
BUG-31-12-2026-03).

After this spec a person defines checks on a prompt, sees pass or fail on every new answer, and can
ask a model to judge an answer against a rubric.

## Shape

This reuses the graders of the core eval service (`exact`, `contains`, `regex`, `schema`) with their
regex guards, the judge prompt and parser of `decaf/with-ai/evals/lib/judge.ts`, and the run of spec 1.
Every type of the reference picker is in, the ones it marks "soon" included (AD-208): Length, Regex,
Boolean, Text, Number, JSON, Format, LLM (our judge), Time and External; ours also keep Schema, and Code
is spec 7. Cost (a ceiling on what one completion cost) is our addition. Text, length, number, boolean, JSON, format, time and cost checks are pure functions of the plugin.
External sends through `egressFetchOnce` of `@decaf-ts/integrations/web`, the egress guard the providers
connection test uses (`plugins/providers/src/backend/services/connection-test.ts:453`). All are tested
from `tests/`.

1. Evaluator edits -> `PromptStudioController` (exists) - definition; its config is a version.
2. A completion reaches `done` -> `PromptRunService` (exists) - takes the enabled evaluators of the prompt.
3. `EvalService` (door 1) - scores `exact`, `contains`, `regex`, `schema` and `llm-judge`; the other types run in the plugin, External through `ExternalEvaluatorClient` (new).
4. A judge call -> `LlmCallGate` (exists after spec 1), then `LlmSelector` (exists), then `CostService` (exists).
5. out: `evaluations` stored on the completion, `UpdateSources` (exists) tells the page.

```mermaid
sequenceDiagram
    participant C as PromptStudioController
    participant R as PromptRunService
    participant E as EvalService
    participant G as LlmCallGate
    participant L as LlmSelector
    participant K as CostService
    participant U as UpdateSources
    participant X as ExternalEvaluatorClient
    C->>R: 1. evaluators saved
    R->>R: 2. completion done
    R->>E: 3. scoreOutput(grader, output)
    E->>G: 4. judge only
    E->>L: 4. judge only
    E->>K: 4. judge only
    R->>X: 3. external only
    R->>U: 5. changed()
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `llm-judge` starts to score; `custom` is refused when a suite is created (`EvalService.ts:336`) instead of failing every case |
| stored data | suites already stored with `custom` keep it and their cases report `error` with that reason; nothing to backfill |
| outbound network | the server now posts answers to addresses a person typed, only through the egress guard |
| readers | eval runs that use `llm-judge` now get real scores; eval runs pass their provider to the selector |

```mermaid
erDiagram
    PromptStudioPrompt ||--o{ PromptStudioEvaluator : "checks"
    PromptStudioEvaluator ||--o{ PromptStudioVersion : "owns config"
    PromptStudioCompletion }o--o{ PromptStudioEvaluator : "was checked by"
```

New: nothing - tables of spec 1.

**Components** (first built here; `new`, `extend` what exists or `compose` from what exists)

| Component | Class | Folder | Base |
| --- | --- | --- | --- |
| Evaluator list | compose | `plugins/prompt-studio/src/ui/components/evaluator-list/` | `ngx-decaf-list` `angular-lib/lib/components/list/README.md` |
| Evaluator form | compose | `plugins/prompt-studio/src/ui/components/evaluator-form/` | `ngx-decaf-crud-form` `angular-lib/lib/components/crud-form/README.md`, `ngx-decaf-harness-modal` `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts` |

Uses, built earlier: tabs and completion card (spec 1).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /prompt-studio/prompts/:id/evaluators` | - | evaluators | `200`, `401`, `403`, `404` | signed in; else `401`, limited device `403` |
| `POST /prompt-studio/prompts/:id/evaluators` | `name`, `kind`, `description?`, `config` | evaluator | `201`, `400`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `PATCH /prompt-studio/evaluators/:id` | `name?`, `description?`, `config?`, `enabled?` | evaluator | `200`, `400`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `DELETE /prompt-studio/evaluators/:id` | - | - | `204`, `401`, `403`, `404` | signed in; else `401`, `403` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Scoring seam of the core | public `EvalService.scoreOutput(grader: EvalGraderSpec, actual: string, expected: string, context?, ...args): Promise<{ score: number; passed: boolean; status: "passed" \| "failed" \| "error"; reason?: string }>`, reached by `Service.get("harness-evals")`; `score` is 0 or 1 for the existing graders and `(mean - 1) / 4` for the judge; `grade` (`EvalService.ts:1119`) keeps its weighted average over `score`, counts `error` as not passed with score 0 and puts `error:` before the reason | copying the graders into the plugin: two regex guards to keep safe; depending on `@decaf-ts/with-ai`: the core has no edge to it (root `AGENTS.md`) |
| 2. Evaluator config | `text { negate, mode: "contains"\|"equals"\|"startsWith"\|"endsWith", caseSensitive, text }`; `length { min?: { op: ">"\|">=", value, unit }, max?: { op: "<"\|"<=", value, unit }, exact?: { value, unit } }`, `unit: "tokens"\|"chars"\|"words"`; `number { value?, min?: { op, value }, max?: { op, value } }`; `regex { pattern, negate }`; `schema { requiredKeys[] }`; `judge { provider, model, rubric: [{ criterion, weight }], threshold }` with `threshold` on the 1 to 5 scale; `boolean { expected?: true\|false }`; `json { rootType: "any"\|"object"\|"array" }`; `format { format: "yaml"\|"xml"\|"email"\|"url"\|"uuid"\|"date" }`; `time { max: { op: "<"\|"<=", value }, min?: { op: ">"\|">=", value }, unit: "ms"\|"s" }`; `cost { max: { op: "<"\|"<=", value }, currency }`; `external { url, timeoutSeconds }` | one free expression field: cannot be edited by a form and needs an interpreter |

| 3. External protocol | `POST <url>`, `Content-Type: application/json`, body `{ version: 1, output, variables, sent }`; answer `200` with `{ passed: boolean, score?: number, reason?: string }` | calling a command on this computer: that is spec 7 and its sandbox |
| 4. Parser dependencies | `yaml` and `fast-xml-parser` in the plugin's `dependencies`, and in the packed desktop server | hand written YAML or XML checks: accept invalid documents |

- Nothing else in this change is hard to reverse

## Criteria

### S1: managing evaluators (P1)

A person defines checks per prompt.

**Acceptance Criteria**

1. WHEN the Evaluators tab is empty THEN the system SHALL explain what evaluators do and offer "Add New"
2. WHEN a person creates an evaluator THEN the system SHALL ask name, type and description and show the fields of that type only
3. IF a prompt already has 6 evaluators THEN the system SHALL answer `409`
4. The system SHALL list each with its type icon, name, "(vN)", a one-line rule in words, its description and an on/off switch
5. WHEN a person edits an evaluator THEN the system SHALL show its version and "EXECUTED" or "NOT EXECUTED"
6. WHEN the config of an executed version changes THEN the system SHALL create a new version; old results keep their version
7. WHEN a person deletes an evaluator and confirms THEN the system SHALL remove it; completions keep their results with its name
8. IF a regex is longer than 2048 characters or unsafe by the core guard THEN the system SHALL answer `400` with the guard's reason
9. IF a judge evaluator names no configured provider and model THEN the system SHALL answer `400`

### S2: running and showing (P1)

New answers are checked by themselves.

**Acceptance Criteria**

10. WHEN a completion reaches `done` THEN the system SHALL set one `running` result per enabled evaluator and finish each on its own
11. WHEN an evaluator is off THEN the system SHALL not run it on new completions
12. The system SHALL show on each completion one status icon per result; pointing or focusing shows type, name, rule, "PASSED", "FAILED" or "ERROR" and the reason
13. IF a check cannot run THEN its result SHALL be `error`, never `failed`
14. WHEN the server restarts with a result `running` THEN the system SHALL set it `error` with "interrupted"

### S3: the rules of each type (P1)

Each type decides as written.

**Acceptance Criteria**

15. WHEN a text check runs THEN the system SHALL apply mode, case and negate to the whole output
    - "not contains —" on an output with one -> failed; `equals "SPAM"` case sensitive on "spam" -> failed
16. WHEN a length check runs THEN the system SHALL compare each bound in its own unit, words split on white space, tokens by `estimateContent`
    - more than 5 chars and less than 7 words, "hello world" -> passed; exact 2 words -> passed
17. WHEN a number check runs THEN the system SHALL first require the trimmed output to be one number with `.` as decimal mark, then apply value or bounds
    - "3.2" with `>= 3.14` and `< 99` -> passed; "about 4" -> failed with "not a number"
18. WHEN a regex check runs THEN the system SHALL use the core bounded worker; a time out is `error`
19. WHEN a schema check runs THEN the system SHALL pass only when the output parses as a JSON object holding every required key
28. WHEN a person opens the type list THEN the system SHALL offer Length, Regex, Boolean, Text, Number, JSON, Format, LLM, Time, External, Schema and Cost (Code arrives with spec 7)
29. WHEN a boolean check runs THEN the system SHALL require the trimmed output to be `true` or `false`, ignoring case, and to equal `expected` when set
    - "True" with no expected -> passed; "true." -> failed; "false" with expected true -> failed
30. WHEN a JSON check runs THEN the system SHALL pass only when the whole trimmed output parses as JSON with the chosen root type
    - an object with root "object" -> passed; the same inside a Markdown code fence -> failed
31. WHEN a format check runs THEN the system SHALL pass only when the whole trimmed output is valid in the chosen format: a YAML or XML document that parses, one email address, one `http` or `https` URL, one UUID, or one `YYYY-MM-DD` date that exists
    - `2026-02-30` as date -> failed; unclosed XML tag -> failed
32. WHEN a time check runs THEN the system SHALL compare the completion's `durationMs` with the bounds
    - 1.2 s against `max < 2 s` -> passed; no duration stored -> `error`
39. WHEN a cost check runs THEN the system SHALL compare the cost stored on the completion with the maximum, in the currency of the evaluator
    - 0.004 USD against `max <= 0.01 USD` -> passed; unknown price (`priceKnown: false`) or a cost in another currency -> `error`, never a conversion

### S5: the external evaluator (P1)

A person's own service decides.

**Acceptance Criteria**

33. WHEN an external check runs THEN the system SHALL post the body of door 3 to the stored URL and take `passed`, `score` and `reason` from the answer
34. IF the URL is not `http` or `https`, holds credentials, or names a blocked address THEN the system SHALL answer `400` at save
35. IF the host resolves to a private, loopback, link-local or reserved address at run time THEN the system SHALL send nothing and set `error`
    - allowed only when the operator set `DECAF_EGRESS_ALLOW_PRIVATE_HOSTS`, read through `allowPrivateEgressFromEnvironment`
36. IF the answer is a redirect, not `200`, over 64 kB, later than the timeout or of another shape THEN the result SHALL be `error` and no redirect is followed
37. IF the request body would pass 1 MB or the project is paused THEN the system SHALL send nothing and set `error`
38. The system SHALL send no key, token, cookie or stored header of the harness to the address

### S4: the LLM judge (P1)

A model grades an answer against a rubric.

**Acceptance Criteria**

20. WHEN a judge runs THEN the system SHALL send the rubric, the sent messages and the output, each marked as data to be judged, to the judge's own provider and model
21. WHEN the answer parses with a score from 1 to 5 for every criterion THEN the system SHALL compute the weighted mean and pass when it is at least the threshold, keeping the rationale as the reason
22. IF the answer does not parse, misses a criterion, or the call fails THEN the result SHALL be `error`
23. IF the project is paused or a budget limit stops THEN the judge SHALL not call the model and its result is `error` with that reason
24. WHEN a judge call returns usage THEN the system SHALL record its cost under the project, apart from the completion's own cost
25. WHEN a harness eval suite uses `llm-judge` THEN `grade` SHALL score it through the same seam, with the provider, model, rubric and threshold of the grader `config`
26. WHEN an eval run names a provider and model THEN the system SHALL call that pair
27. IF a suite is created with a `custom` grader THEN the system SHALL answer `400`

## Out of scope

| Excluded | Why |
| --- | --- |
| code evaluator | spec 7 |
| running evaluators again on old completions | not seen in the reference |
| evals screens (BUG-31-12-2026-02) | Prompt Studio does not use them; the bug stays open |
| filtering completions by evaluator result | not seen in the reference |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| limit of 6 | counts every kind, ours too | one limit, as the reference shows | n |
| judge scale and threshold | 1 to 5 per criterion, default threshold 4 | the scale of the ported prompt | n |
| Boolean | output is `true` or `false`, optional expected value | the reference draws no behaviour | n |
| JSON | output parses as JSON, with a root type; required keys stay in Schema | the reference draws no behaviour | n |
| Format | YAML, XML, email, URL, UUID, date | the reference names only "json, yaml, ..." | n |
| Time | the time the answer took to be generated, not a date inside the output | the reference draws no behaviour; the other reading is "the output is a time" | n |
| External | POST to a person's URL, answer `{ passed, score?, reason? }`, 1 to 30 s timeout default 10 | the reference draws no behaviour | n |
| External authentication | none: no headers or secrets in this version | a secret needs the vault and its own rules | n |
| External and private addresses | blocked unless the operator switch is set | the same rule as other outbound calls | n |
| judge prompt | ported into the core, not imported from `with-ai` | the file is under `evals/`, which the analysis says is not published | n |

**Stated limitation:** an answer can carry text that steers the judge. Marking it as data lowers that risk and does not remove it.

**Open questions:**
- blocks go-live: the published `@decaf-ts/integrations` lacks the egress fix for private IPv4 inside IPv6 and for `fec0::/10` (root `AGENTS.md`, "Decaf packages with a pending release"). External must not ship on the unfixed build.

## Differences from the source

None - the captures are functional reference only (AD-206); every picker type is in by owner decision (AD-208); their behaviour is in Assumptions.

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | routes and persistence |
| `harness-ui-components` | list, dialog, badges |
| `harness-ui` | modal, menu |
| `decaf-angular` | entry point, forms |
| `decaf-angular-component` | component structure |
| `decaf-angular-testing` | component specs |
| `security-check` | regex guard, judge input and the outbound address |
| `typescript` | config union |

## Sources

- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md` - binding - owner decisions
- `workdocs/ai/artifacts/BUG-31-12-2026-01-llm-judge-grader-fails-every-case.md`, `BUG-31-12-2026-03-eval-run-ignores-requested-provider.md` - closed by this spec, moved to `artifacts/.history/`
- `/home/demerson/development/pdm/decaf/with-ai/evals/lib/judge.ts` - prompt and parser to port
- `workdocs/ai/analisys/assets/promptmetheus/` (`archery/04`, `12`, `21` for the picker list; `docs/evaluators-01` to `04`; `video/055` to `066`) - functional reference (AD-206)
