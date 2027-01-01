# Evaluator form (`ngx-decaf-harness-evaluator-form`)

Guide for LLM agents using the add/edit form of a Prompt Studio evaluator.

## What it is

The modal form that creates an evaluator of a prompt or edits one, with the fields of its kind
only. It is hosted by `ngx-decaf-harness-evaluator-list` and opened by Add New and the row edit
action. The modal frame is the shared `ngx-decaf-harness-modal`.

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

- **Basics:** name, type and description. The type picker offers exactly the twelve kinds of
  `PROMPT_STUDIO_EVALUATOR_KINDS` with their translated names (Length, Regex, Boolean, Text,
  Number, JSON, Format, LLM, Time, External, Schema, Cost); Code arrives with spec 7 and is never
  offered. In edit mode the type is locked (a patch changes config, not kind).
- **Fields of the chosen kind only** (door 2 shapes): text mode/text/caseSensitive/negate; length
  min/max/exact bounds with unit tokens|chars|words; number value/min/max; regex pattern/negate;
  schema required keys (comma separated); judge provider/model/threshold and a rubric list with
  add/remove criterion rows; boolean expected (not set/true/false); JSON root type; format;
  time max/min bounds and unit ms|s; cost max bound and currency (uppercased); external URL and
  timeoutSeconds.
- **Edit meta:** edit mode shows "Version (vN)" and "EXECUTED" or "NOT EXECUTED" from the stored
  view (`configVersion`, `executed`).
- **Saving:** the draft config is validated with the shared `validateEvaluatorConfig` before the
  request; create sends `POST /prompt-studio/prompts/:id/evaluators`, edit sends
  `PATCH /prompt-studio/evaluators/:id` with the draft name, description, config and
  `baseVersion` (the version the form opened with). A refusal shows its message in an alert.
- **Stale tab (do not regress):** a `409` never overwrites the newer config silently. The form
  reads `listEvaluators(promptId)`, adopts the head `configVersion` as the new `baseVersion`
  (and its `executed` mark), keeps the typed values and shows the reload notice
  (`harness.promptStudio.evaluators.stale`); the next save sends the new base.
- **Unsaved input (do not regress):** closing with a draft that differs from the opening snapshot
  opens the discard confirmation ("Keep editing" / "Discard"); Keep editing keeps the modal and
  the typed text, Discard closes without saving. The delete action asks in its own confirmation
  modal before sending `DELETE`.
- **Test ids:** `prompt-studio-evaluator-form`, `-form-body`, `-form-version`, `-form-executed`,
  `-form-stale`, `-form-error`, `prompt-studio-evaluator-field-<name>` (`name`, `kind`,
  `description`, `mode`, `text`, `caseSensitive`, `negate`, `min-op`, `min-value`, `max-op`,
  `max-value`, `exact`, `exact-value`, `unit`, `number-value`, `pattern`, `requiredKeys`,
  `provider`, `model`, `rubric`, `criterion-N`, `weight-N`, `add-criterion`, `threshold`,
  `expected`, `rootType`, `format`, `currency`, `url`, `timeoutSeconds`), `-save`, `-cancel`,
  `-delete`, `-discard`, `-discard-confirm`, `-keep-editing`, `-delete-dialog`, `-delete-confirm`.

## Gotchas (do not regress)

- `baseVersion` comes from the version the form opened with, not from the input list: a list
  reload while the form is open must not move it, only a `409` reload does.
- The draft is loaded when `open` becomes true; reopening reloads it from `evaluator` and clears
  errors and stale notices.
- Number fields are sent as numbers; blank or malformed text yields `NaN` and the shared validator
  reports the field instead of saving an invalid config.

## Tests

`evaluator-form.component.spec.ts` proves C14 (exactly the twelve kinds and only the chosen
type's fields) and C16 (version and EXECUTED / NOT EXECUTED), plus the discard confirmation and
the stale `baseVersion` reload. Run it with:

```bash
npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'
```
