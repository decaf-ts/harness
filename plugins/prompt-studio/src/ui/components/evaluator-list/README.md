# Evaluator list (`ngx-decaf-harness-evaluator-list`)

Guide for LLM agents using the Evaluators tab list of Prompt Studio.

## What it is

The evaluators of one prompt, drawn on the Evaluators tab of the editor and owned by the
`prompt-studio` plugin. It shows the kind icon, name, config version, one-line rule in words,
description, the on/off switch and the edit action of each evaluator, hosts the evaluator form in
add and edit modes, and reports every change with `changedEvent` so its owner reloads the list and
the tab count.

## Consumer API

```html
<ngx-decaf-harness-evaluator-list
  [promptId]="prompt.id"
  [evaluators]="evaluators()"
  [disabled]="disabled()"
  (changedEvent)="reloadEvaluators()"
/>
```

| Input | Type | Default | Contract |
| --- | --- | --- | --- |
| `promptId` | string | `""` | Prompt that owns the evaluators (sent on create). |
| `evaluators` | `readonly PromptStudioEvaluatorView[]` | `[]` | Evaluators in stored order; an empty list draws the empty state. |
| `disabled` | boolean | `false` | Locks Add New, toggles, edit and the form. |

| Output | Type | Contract |
| --- | --- | --- |
| `changedEvent` | void | After a toggle, save or delete; the owner reloads `listEvaluators`. |

Standard `IDecafComponent` members: `theme`, `className`, `uid`, `locale`, `refreshing`,
`enableDarkMode`. Theme slots: `IHarnessPromptStudioEvaluatorListTheme` in `theme.ts`.

## Behavior contracts

- **Empty state:** no evaluator draws the explanation (`harness.promptStudio.evaluators.emptyDescription`)
  and the "Add New" button (`harness.promptStudio.evaluators.addNew`); Add New opens
  `ngx-decaf-harness-evaluator-form` in add mode (`open`).
- **Row (each of the thirteen kinds):** kind icon from `PROMPT_STUDIO_EVALUATOR_ICONS` (shared with
  the completion card through `helpers/evaluators.ts`), name, version tag "Version (vN)" of
  `configVersion`, the kind name, the one-line rule from `evaluatorRule(kind, config,
  translate)` in the caller's language (negated text modes use their own grammar and units come
  from the translated options), the description when present, a checkbox switcher and an
  icon-only edit button with a kit tooltip and `aria-label` ("Edit {name}").
- **On/off switch:** clicking the switcher sends `PATCH /prompt-studio/evaluators/:id`
  `{ enabled }` and shows the stored row at once; a refusal shows the message in an alert and
  puts the switch back to the stored state. Turning a code evaluator on sends
  `{ enabled: true, confirmCode: true, baseUpdatedAt }` with the `updatedAt` of the row whose code
  was confirmed; a stale `409` keeps it off and reloads the stored row so the next confirmation
  shows the other tab's code. `changedEvent` fires after the answer so the owner reloads the list
  and the Evaluators tab count.
- **At the limit:** with six evaluators Add New is disabled (a prompt keeps at most six).
- **Edit reloads first:** the edit action asks the transport for `listEvaluators(promptId)` and
  opens the form with the stored row (falling back to the row it has when the read fails), so
  closing after a stale `409` and clicking Edit again shows the other tab's values, not the old
  row the list received before.
- **Network notice:** the list calls `transport.codeSandbox()` (`GET /prompt-studio/code-sandbox`)
  on load and again whenever its `promptId` or `evaluators` input changes (late answers are
  dropped), and, when a listed row has kind `code` and the server reports `networkIsolated: false`,
  shows `harness.promptStudio.evaluators.codeNetworkNotice` (testid
  `prompt-studio-code-network-notice`, role `status`) saying the network is not isolated for code
  evaluators on this machine. Because the owner reloads the evaluators after a completion, an
  open tab updates the notice once a code run proves the network cut is unavailable.
- **Test ids:** `prompt-studio-evaluators`, `prompt-studio-evaluators-empty`,
  `prompt-studio-code-network-notice`,
  `prompt-studio-evaluator-add`, `prompt-studio-evaluator-row` (`data-kind`,
  `data-evaluator-id`), `prompt-studio-evaluator-icon`, `-name`, `-version`, `-kind`, `-rule`,
  `-description`, `-toggle`, `-edit`, `prompt-studio-evaluators-error`.

## Gotchas (do not regress)

- The list never owns the persisted list: it sends the toggle through `PROMPT_STUDIO_TRANSPORT`
  and emits `changedEvent`; the workspace calls `listEvaluators(promptId)` and feeds the input.
- The rule shown on a row comes from `evaluatorRule` in `@decaf-ts/harness-prompt-studio/shared`
  through the shared helper in `ui/helpers/evaluators.ts`, never from a local switch; the stored
  result keeps its frozen English rule while the row is translated for the person's language.
- The form dialog is rendered inside this component; testing for it uses its body testid
  (`prompt-studio-evaluator-form-body`), not the host tag, which exists even while closed.

## Tests

`evaluator-list.component.spec.ts` proves C13 (empty state and Add New opening the form), C14
(Edit reopens the form after keeping typed edits from the X and after discarding), the stored row
reload before reopening after a stale `409`, C15 (all thirteen kinds with icon, name, "(vN)",
translated rule, description and a toggle that sends `PATCH` enabled) and C26 (an imported code
evaluator is off; turning it on shows its code, cancel leaves it off and confirm sends
`PATCH { enabled: true, confirmCode: true, baseUpdatedAt }`). C36 proves that a stale code
confirmation answers `409`, reloads the row and shows the other tab's code before turning it on.
The network-not-isolated notice is proven for a code row when `codeSandbox().networkIsolated` is
false, and its refresh is proven when the list input changes after a code run makes the server
report `networkIsolated: false`.
Run it with:

```bash
npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'
```

## External evaluator confirmation (spec 6)

- Turning an external evaluator (`kind === "external"`) on first opens a confirmation modal
  (`prompt-studio-evaluator-external-modal`) showing its URL (`prompt-studio-evaluator-external-url`);
  cancelling sends nothing and reverts the switch; only "Turn on" sends
  `PATCH { enabled: true }` (C68).

## Code evaluator confirmation (spec 7)

- Turning a code evaluator (`kind === "code"`) on first opens a confirmation modal
  (`prompt-studio-evaluator-code-modal`) holding the translated warning
  (`prompt-studio-evaluator-code-text`) and its code in `ngx-decaf-harness-chat-code-block`
  (`prompt-studio-evaluator-code`, theme slot `modalCode`); cancelling
  (`prompt-studio-evaluator-code-cancel`) sends nothing and reverts the switch, confirming
  (`prompt-studio-evaluator-code-confirm`) sends `PATCH { enabled: true, confirmCode: true,
  baseUpdatedAt }` (C26, C36). Other kinds keep the immediate toggle.
