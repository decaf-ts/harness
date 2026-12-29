# Implementer, workflow-triggers slice 12: the form of an answer, and the models of a block

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 11 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A model block says the form of its answer, a wrong one never goes on, a branch reads its fields; a block has its own cheap and fallback models, and the person says what happens at the cap.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html` ("Model routing", "Budget & exit", "Output schema"). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/workflow/executor.ts`: the branch of `isLlmBlock`, `canRoute`, `reserves`, `buildRequest`, `readPath`, `operandValue`, `interpolate`; `limits.ts` (slice 9), `entered` (slice 11).
2. What nothing reads today: `WorkflowBlock.cheapModel` and `fallbackModel` (`git grep -n "cheapModel" -- src/backend/core/workflow`: only the ones of the agent are used).
3. `harness-block-inspector.component.html`, from the model to `inspector-routes`, and its `routing`.
4. `plugins/core/src/ui/preferences/harness-providers-api.ts`, `HARNESS_PROVIDERS_API.aiProviders()` and the type `LlmProviderDescriptor`; `plugins/projects/src/ui/components/replan/` (Teams 15), how it uses `ngx-decaf-multi-select`.

## Server

**The form.** `config.schema`, a text with JSON, for `llm` and `agent`. `src/backend/core/workflow/answerForm.ts` (new), pure, with no new dependency:
```ts
export type AnswerForm = { type: "object" | "array" | "string" | "number" | "integer" | "boolean"; properties?: Record<string, AnswerForm>; required?: string[]; items?: AnswerForm; enum?: (string | number)[]; minimum?: number; maximum?: number; description?: string };
/** Reads the text of the field; throws a `WorkflowRunError` that names what is wrong. */
export function readForm(text: string): AnswerForm;
/** The value, or why it does not have the form: `<path>: <what was expected>`. */
export function checkAnswer(form: AnswerForm, answer: string): { value: unknown } | { why: string };
```
- `readForm`: only the words of the type above, the first level an `object`, 5 levels, 100 fields, 8,000 characters; another word is refused by its name, so that nobody trusts a rule that is not held. With no `required`, every field is required. A name of a field matches `/^[A-Za-z][A-Za-z0-9_]{0,40}$/` and is none of `constructor`, `prototype`, `__proto__`.
- `checkAnswer`: the JSON of the answer: all of it, else what is inside the first block between three backticks, else from the first `{` to the last `}`. A field that the form does not name is left out of the value.
- `validation.ts`: a form that `readForm` refuses → problem `answer.form` with the block id and the reason.

**In the loop of tries**, after the answer and before the exit condition: with a form, `checkAnswer`; wrong → the try failed, `The answer does not have the form: <why>`. Right → `output` = the JSON of the value, indented by 2, and `WorkflowBlockResult.data` = the value; this is what "forced JSON" and "exit: valid JSON" of the base mean.
- The model is told: an empty line and `Answer only with JSON of this form: <the form in one line>` at the end of the system text of an `llm`, or of the `prompt` given to `runAgent`. On a new try after a wrong form, also `Your last answer was refused: <why>`.
- **Reading a field**: `last.<path>` in `{{ }}` and in the condition of a branch reads the `data` that entered the block; with several blocks connected, `last.<id of the block>.<path>`. In `exit`, `last` and `last.<path>` are the answer of this block. An id has a hyphen (`llm-2`, `newBlock`): the pattern of `interpolate`, and the one of slice 8 for a command, take `[\w.-]+`. A branch or a gate passes `data` on as it passes the text. `last` alone stays the text. The same rules of `readPath`. So `last.confidence >= 0.8` works as the exit of a block or as the condition of a branch: a low confidence is an exit condition that is false, and goes by the route `failed` of slice 9.

**The models of a block `llm`** (an `agent` block uses the ones of its agent, whose page has them):
- `config.models?: { cheap?: string; fallbacks?: string[] }`, each `<provider>/<model>`, cut at the first `/`; up to 3 fallbacks. `cheapModel` and `fallbackModel` of a document of before are read as `<provider of the block or of the application>/<model>`.
- The first try uses the model of the block, else the one of the run, else the one of the application. A try after a wrong form or a false exit uses `cheap` when there is one: it is the model of the tries, as the base says. A provider that fails goes to the next of `fallbacks` in the same try, by `routing.executeWithFallback` with `reserves`, as an agent today: `canRoute` accepts also a block `llm` with a model of its own or fallbacks. A model that no active provider has fails with its name.
- `WorkflowBlockResult.model?: string` = the one that answered.

**At the cap of the block**, `config.onCap`: `"stop"` (absent) → as slice 9. `"main"` → one more try, only one, with the main model of the application, or of the agent for an `agent` block, and the cost of the block starts again from zero for it; a second time at the cap stops. The cap of the run wins always. `limits.ts` reads it; another value → `limits.onCap`.

## Map of the inspector (`llm`, `agent`)

| Part of the base | Component and exact props | Text (`harness.workflow.inspector.*`) | Drawn today at |
| --- | --- | --- | --- |
| "Block haiku-4.5", "in effect" | `ngx-decaf-label` + `ngx-decaf-select` in place of the free text, for an `llm`: "Of the application", then each `<provider>/<model>` of `aiProviders()`; under it the list `inspector-routes` of today, with `ngx-decaf-badge color="success" size="small"` in the line that is in effect | `model`, `modelDefault`, `routing.inEffect` | `harness-block-inspector.component.html:43`, `:62` |
| "$0.80/M in" | drawn by slice 14, from the price of the last call: the list of the providers has no price | - | - |
| "Cheap haiku-4.5, retries, drafts" | the same select, with "None" | `cheap`, `cheapHelp`, `none` | `:43` |
| "Fallback gpt-5-mini → gemini-flash" | `ngx-decaf-label` + `ngx-decaf-multi-select [options] [(selected)]`, in the order chosen | `fallbacks` | replan window of Teams 15 |
| "Agent", "Global" | lines of the list of today; the global one enters it, the provider and the model of the application, as the composer of the chat takes them from `HARNESS_PROVIDERS_API` | `routing.agent`, `routing.global` | `:62` |
| "On cap reached escalate to primary / stop & report" | `ngx-decaf-label` + `ngx-decaf-select`, two options, in the place of the text of slice 9 | `exec.onCap`, `exec.onCapStop`, `exec.onCapMain` | slice 9 |
| "Output schema" | `ngx-decaf-label` + `ngx-decaf-text-area [rows]="5"`, after the exit condition, with the help and the problem of the validation under it | `form`, `formHelp` | `:26` |
| "On low confidence, route → escalate" | the help of the exit condition | `exec.exitHelp`, changed | `:122` |
| "exit: valid JSON", "forced JSON" on the block | in `nodeIo`, second text, only with a form | `stage.form` | `harness-workflow-canvas.component.html:252` |
| "haiku", "max 2k out" on the block | in `nodeIo`, first text, when there is no cost: the model and the limit of output | `stage.maxOut` | the same |
| "Open in prompt evaluation →" | not drawn: the page of the evaluations has no address (`src/frontend/src/app/AppRoutes.ts`); it is of the spec `evals-page`, which does not exist yet | - | - |

States: the models cannot be read → the selects keep the value of the document as their only option, and `modelsFailed` under them; a value that no provider has stays shown with `modelGone`.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `inspector.modelDefault` / `inspector.none` | The model of the application / None | O modelo da aplicação / Nenhum |
| `inspector.cheap` / `inspector.cheapHelp` | Model of the new tries / Used when an answer was refused. | Modelo das novas tentativas / Usado quando uma resposta foi recusada. |
| `inspector.fallbacks` | When a provider fails, in this order | Quando um provedor falha, nesta ordem |
| `inspector.modelsFailed` / `inspector.modelGone` | The models could not be read. / No active provider has this model. | Não foi possível ler os modelos. / Nenhum provedor ativo tem este modelo. |
| `inspector.routing.inEffect` / `inspector.routing.global` | in effect / Application | em uso / Aplicação |
| `inspector.exec.onCap` / `inspector.exec.onCapStop` / `inspector.exec.onCapMain` | At the cap / Stop and say so / Try once with the main model | No máximo / Parar e avisar / Tentar uma vez com o modelo principal |
| `inspector.exec.exitHelp` | For example: last.confidence >= 0.8. When it is false the block counts as failed. | Por exemplo: last.confidence >= 0.8. Se for falsa, o bloco conta como falhado. |
| `inspector.form` / `inspector.formHelp` | Form of the answer (JSON) / A branch reads its fields as last.name. Example: {example} | Forma da resposta (JSON) / Uma decisão lê os campos como last.nome. Exemplo: {example} |
| `stage.form` / `stage.maxOut` | JSON / up to {n} | JSON / até {n} |

`formHelp` is translated with `{ example: '{"type":"object","properties":{"size":{"type":"string","enum":["S","M","L"]},"confidence":{"type":"number"}}}' }`.

## Tests first

`tests/unit/core/workflow/answer-form.test.ts` (new), a table: each word of the form right and wrong, JSON inside a text, between backticks, none; a word that is not held is refused; a name that is forbidden.
`tests/integration/core/workflow/workflow-answer.test.ts` (new): "an answer with another form is refused and tried again with its reason"; "the fields are read by the next block, a branch and the exit" (also after a gate, and after a Merge by the id `llm-2`); "a low confidence goes by the route of a failure"; "the models of the block are used: first, new tries, a provider that fails"; "at the cap it stops, or tries once with the main model"; "a document of before keeps its two models".
`tests/unit/core/workflow/validation.test.ts` (add): `answer.form`, `limits.onCap`.
`harness-block-inspector.component.spec.ts` (add): "offers the models and says which one is in effect"; "writes the form and shows what is wrong in it"; "says what happens at the cap"; "keeps the value when the models cannot be read". `harness-workflow-canvas.component.spec.ts` (add): "the block says its model, its limit and its form".

## Checks

```bash
npm --prefix plugins/studio-workflows run build
npx vitest run tests/unit/core/workflow tests/integration/core/workflow tests/integration/core/studio tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'   # all pass
git diff <base>..HEAD -- package.json plugins/studio-workflows/package.json   # prints nothing
```

## Documentation in the same change

README of the inspector and of the canvas (the words a form may have); `src/backend/core/AGENTS.md`; door 5 in `workdocs/ai/specs/STATE.md` gains `schema`, `models` and `onCap`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **No new component**, except one this page names as new. The order is: use the ready one as it is; give it the content or the input it takes; add an input to it, in the plugin that owns it. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens. No colour literal, no size by hand, no `style`, no `styles:`, no semantic class. The dark pair is in the same class string. A button you add takes `fill`, `color` and `size`, never `[unstyled]`; a select or an input takes no `className` of look.
- Action buttons are aligned to the RIGHT, the main one last. In a window: `<div dcfModalFooter>`, with no class of its own.
- Text contrast of 4.5:1 or more in light and dark; everything works by keyboard; it holds at 390 px, where the parts of a row wrap.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- A library of JSON schema. A word of a form that is accepted and not held.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/workflow-triggers/plan.md`, "Who owns each decision".
- A connection, an event stream or a timer in the page that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call a real Jira or GitHub: the tests give a client of their own.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A model that no generated route may reach is `false` in `resolveHarnessControllerExposure` and is in the two lists of models of `src/backend/server/module.ts`, as `TaskMessage`, and has `expose("never")(<Model>)` in the controller that serves it.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-12.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
