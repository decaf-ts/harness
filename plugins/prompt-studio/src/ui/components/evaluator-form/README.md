# Evaluator form (`ngx-decaf-harness-evaluator-form`)

Guide for LLM agents using the add/edit form of a Prompt Studio evaluator.

## What it is

The modal form that creates an evaluator of a prompt or edits one, with the fields of its kind
only. It is hosted by `ngx-decaf-harness-evaluator-list` and opened by Add New and the row edit
action. The modal frame is the shared `ngx-decaf-dialog`.

## Consumer API

```html
<ngx-decaf-harness-evaluator-form
  [(open)]="formOpen"
  [promptId]="promptId"
  [evaluator]="editing"
  [disabled]="disabled"
  (savedEvent)="handleSaved($event)"
  (deletedEvent)="handleDeleted($event)"
  (closedEvent)="handleClosed()"
/>
```

| Input / model | Type | Default | Contract |
| --- | --- | --- | --- |
| `open` | boolean model | `false` | Opens the modal; the form writes `false` when it closes. |
| `promptId` | string | `""` | Prompt that receives the created evaluator. |
| `evaluator` | `PromptStudioEvaluatorView \| null` | `null` | `null` creates; a view edits it and prefills the draft. |
| `disabled` | boolean | `false` | Locks the fields and buttons. |

| Output | Type | Contract |
| --- | --- | --- |
| `savedEvent` | `PromptStudioEvaluatorView` | The stored evaluator after create or patch. |
| `deletedEvent` | string | The deleted evaluator id. |
| `closedEvent` | void | The form closed (saved, deleted or discarded). |

Standard `IDecafComponent` members: `theme`, `className`, `uid`, `locale`, `refreshing`,
`enableDarkMode`. Theme slots: `IHarnessPromptStudioEvaluatorFormTheme` in `theme.ts`.

## Behavior contracts

- **Basics:** name, type and description. The type picker offers exactly the thirteen kinds of
  `PROMPT_STUDIO_EVALUATOR_KINDS` with their translated names (Length, Regex, Boolean, Text,
  Number, JSON, Format, LLM, Time, External, Schema, Cost, Code). In edit mode the type is locked
  (a patch changes config, not kind).
- **Fields of the chosen kind only** (door 2 shapes): text mode/text/caseSensitive/negate; length
  min/max/exact bounds, each with its own unit selector (tokens|chars|words) so mixed units
  survive save; number value/min/max; regex pattern/negate; schema required keys (comma
  separated); judge provider/model chosen from the configured providers' models through
  `ngx-decaf-harness-chat-model-selector` (`ownTools` CLI providers and `ownTools` models left
  out) under the visible "Provider and model" label, threshold and a rubric list with add/remove
  criterion rows; boolean expected (not set/true/false); JSON root type; format; time max/min
  bounds and unit ms|s; cost max bound and currency (uppercased); external URL and timeoutSeconds;
  code: the shared `ngx-decaf-harness-text-editor` (`path="evaluate.js"`, field testid
  `prompt-studio-evaluator-field-code`), prefilled with
  `PROMPT_STUDIO_CODE_EVALUATOR_EXAMPLE` (the signature shown as a comment and a simple body) when
  Code is chosen on an empty draft, sent as `config: { code }` (the body of
  `function evaluate({ output, variables, sent })`; an unparseable body is refused by the server
  with `400` and shown in the form alert). The editor is inside the `fieldCycles` block, so a
  cancelled navigation and Keep editing recreate it with the draft code (typed code is never
  lost). Switches (case sensitive, negate, exact) carry visible labels. On the Code field the
  form calls `transport.codeSandbox()` (`GET /prompt-studio/code-sandbox`) and, when the server
  reports `networkIsolated: false`, shows `harness.promptStudio.evaluators.codeNetworkNotice`
  (testid `prompt-studio-evaluator-code-network-notice`, role `status`), warning that the code
  sandbox on this machine runs without its own network namespace.
- **Edit meta:** edit mode shows "Version (vN)" and "EXECUTED" or "NOT EXECUTED" from the stored
  view (`configVersion`, `executed`).
- **Saving:** the draft config is validated with the shared `validateEvaluatorConfig` before the
  request; create sends `POST /prompt-studio/prompts/:id/evaluators` (a `409` for the
  six-evaluator limit shows the limit message), edit sends `PATCH /prompt-studio/evaluators/:id`
  with the draft name, description, config, `baseVersion` and `baseUpdatedAt` (the version and
  row `updatedAt` the form opened with). A refusal shows its message in an alert.
- **Stale tab (do not regress):** a `409` on edit never overwrites the newer row silently, also
  when the change was only name, description or enabled on an evaluator never executed. The form
  reads `listEvaluators(promptId)`, adopts the head `configVersion` and `updatedAt` as the new
  `baseVersion`/`baseUpdatedAt` (and its `executed` mark), keeps the typed values and shows the
  reload notice (`harness.promptStudio.evaluators.stale`); the next save sends the new bases.
- **Unsaved input (do not regress):** closing with a draft that differs from the opening snapshot
  (Cancel, X, Escape or backdrop) opens the discard confirmation ("Keep editing" / "Discard")
  over the closed form; only the explicit Discard button discards: closing the discard question
  with its X, Escape or the backdrop keeps editing and resolves a pending route navigation as
  stay. Keep editing brings the form back with the typed text; Discard closes without saving.
  Leaving the route asks the same question through `leavePromptStudioGuard`
  (`@decaf-ts/harness-prompt-studio/ui/shell`), and a browser reload or close triggers
  `beforeunload` while the form is dirty. A cancelled navigation re-binds the fields to the draft:
  the library clears the value of every form field on a navigation start, so the field controls
  are recreated (`fieldCycles`) when a navigation is cancelled or Keep editing is chosen, otherwise
  the draft stays intact while the inputs show placeholders. The delete action asks in its own
  confirmation modal before sending `DELETE`; dialog titles are translated keys (`discardTitle`,
  `deleteTitle`).
- **Test ids:** `prompt-studio-evaluator-form`, `-form-body`, `-form-version`, `-form-executed`,
  `-form-stale`, `-form-error`, `prompt-studio-evaluator-field-<name>` (`name`, `kind`,
  `description`, `mode`, `text`, `caseSensitive`, `negate`, `min-op`, `min-value`, `min-unit`,
  `max-op`, `max-value`, `max-unit`, `exact`, `exact-value`, `exact-unit`, `number-value`,
  `pattern`, `requiredKeys`, `provider`, `model`, `rubric`, `criterion-N`, `weight-N`,
  `add-criterion`, `remove-criterion-N`, `threshold`, `expected`, `rootType`, `format`,
  `currency`, `url`, `timeoutSeconds`), `prompt-studio-evaluator-code-network-notice`, `-save`,
  `-cancel`, `-delete`, `-discard`,
  `-discard-confirm`, `-keep-editing`, `-delete-dialog`, `-delete-confirm`.

## Gotchas (do not regress)

- `baseVersion` and `baseUpdatedAt` come from the version and row the form opened with, not from
  the input list: a list reload while the form is open must not move them, only a `409` reload
  does. The backend bumps `updatedAt` on every PATCH and refuses a stale `baseUpdatedAt` with
  `409`, including name/description/enabled changes that do not move `configVersion`.
- The draft is loaded when `open` becomes true; reopening reloads it from `evaluator` and clears
  errors and stale notices.
- Number fields are sent as numbers; blank or malformed text yields `NaN` and the shared validator
  reports the field instead of saving an invalid config.

## Tests

`evaluator-form.component.spec.ts` proves C14 (exactly the thirteen kinds and only the chosen
type's fields), C5 (choosing Code shows the shared code editor with the starting example and
saves the typed code), typed code kept after Keep editing and a cancelled navigation, C16
(version and EXECUTED / NOT EXECUTED), per-bound length units, the Keep
editing flow from X and Escape and from the discard question's X, the field re-bind after a
cancelled navigation, translated dialog titles, visible switch labels, the judge model
picker, the stale `baseUpdatedAt` base reload, the route leave guard and `beforeunload`, the
six-evaluator limit `409` message, and the code network-not-isolated notice (shown when
`codeSandbox().networkIsolated` is false, absent otherwise). Run it with:

```bash
npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'
```
