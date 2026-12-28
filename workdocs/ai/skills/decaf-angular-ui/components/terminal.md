---
components:
  - selector: ngx-decaf-terminal-approval
    intent: Approval card for one pending terminal tool call that emits the chosen allow, always, switch, deny or instead decision.
    triggers: [aprovar comando, aprovação de comando, aprovar ferramenta do terminal, terminal tool approval, command approval]
    notFor:
      - when: the user must answer questions or pick options
        use: ngx-decaf-terminal-question
      - when: a simple yes or no page dialog is enough
        use: ngx-decaf-modal-confirm
  - selector: ngx-decaf-terminal-emulator
    intent: Interactive xterm terminal surface that emits typed input and grid resizes and receives output through methods.
    triggers: [emulador de terminal, terminal interativo, console de shell, terminal emulator, xterm terminal]
    notFor:
      - when: editing source code instead of running a shell
        use: ngx-decaf-code-editor
      - when: orchestrating pending questions and approvals for a session
        use: ngx-decaf-terminal-surface
  - selector: ngx-decaf-terminal-question
    intent: Form that collects answers for a batch of terminal questions with options and free text.
    triggers: [perguntas do terminal, responder perguntas do agente, questionário do terminal, terminal question, agent questions]
    notFor:
      - when: the user must approve or deny a tool call
        use: ngx-decaf-terminal-approval
      - when: a model-driven CRUD form is required
        use: ngx-decaf-crud-form
  - selector: ngx-decaf-terminal-surface
    intent: Composition surface that lists pending terminal interactions and delegates the active one to a question form or approval card.
    triggers: [superfície do terminal, interações pendentes do terminal, terminal surface, painel de interações do agente]
    notFor:
      - when: only a streaming shell is needed
        use: ngx-decaf-terminal-emulator
      - when: only one question form is rendered
        use: ngx-decaf-terminal-question
      - when: only one approval card is rendered
        use: ngx-decaf-terminal-approval
---

# terminal

## Example

```html
<ngx-decaf-terminal-approval
  [payload]="activeApproval()"
  [disabled]="busy()"
  (decideEvent)="decide($event)"
  (cancelEvent)="cancelActive()"
/>
```

```html
<ngx-decaf-terminal-question
  [questions]="activeQuestions()"
  [disabled]="busy()"
  (answeredEvent)="submitAnswer($event)"
  (cancelEvent)="cancelActive()"
/>
```

```html
<ngx-decaf-terminal-emulator
  [writable]="true"
  [scrollback]="1000"
  ariaLabel="Terminal"
  (dataEvent)="sendInput($event)"
  (resizeEvent)="resizePty($event)"
/>
```

```html
<ngx-decaf-terminal-surface
  [interactions]="interactions()"
  [activeId]="activeId()"
  [title]="selectedTitle()"
  [disabled]="busy()"
  (selectEvent)="select($event)"
  (answerEvent)="answer($event)"
  (cancelEvent)="cancel($event)"
/>
```

## Common mistakes

- All four components are presentation-only: the host performs API calls, owns state and applies the emitted answer or decision.
- Approval defaults to the Deny row; the choices row is hidden when `payload.choices` is empty, and `disableAlways` hides the Always row and renumbers the rows below.
- Approval decision mapping: Allow `{approved:true}`, Always `{approved:true, always:true}`, Choices `{approved:true, choice}`, Deny `{approved:false}`, free text `{approved:false, instead}` (plain deny when blank).
- Approval has no Cancel button: Escape emits `cancelEvent`; `disabled` blocks confirm and cancel; the `reason` input overrides the payload reason.
- Question state resets whenever `questions` changes; an unanswered submit sets `invalid`, renders the alert and emits nothing; secret questions render a password field with `autocomplete="new-password"`.
- Emulator consumers must install `@xterm/xterm` and `@xterm/addon-fit`; the imports stay lazy, `write()` and `reset()` are methods, and there is no public `theme` input.
- Emulator fitting runs in read-only mode too and emits `resizeEvent` only when the grid changes; Tab and Shift+Tab release focus instead of trapping it.
- Surface rows whose status is not `pending` are filtered; a non-array `interactions` payload normalizes to an empty list; `activeId` falls back to the first pending row or `null`.
- Terminal i18n keys live under `agent.terminal.*` in the catalogs; repeatable controls derive ids from `uid()`, never static ids.

## Accessibility

**Built in:** Approval is a labelled `role="group"` with a `role="radiogroup"` of `role="radio"` rows, arrow navigation, Enter select-and-confirm, Space select, Escape cancel and a focusable arguments `<pre>`. Question is a labelled form with per-question fieldset and legend, a `role="alert"` invalid error and per-instance ids. Emulator gives the xterm textarea a translated or explicit `aria-label`, releases Tab focus and renders the unavailable copy as `role="status"`. Surface renders a named region, a polite pending-count status, `ariaPressed` rail buttons and a named detail region; disabled states block emissions in every component.

**You must provide:** Meaningful payloads (tool name and arguments or question text and options), `ariaLabel` for a specific emulator name, host-side answer and cancel handling, `disabled` while a request is in flight, and a sized container for the emulator and surface.

## API

<!-- api:start -->
### `ngx-decaf-terminal-approval`

Class `TerminalApprovalComponent` · entry `@decaf-ts/for-angular/terminal`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `locale` | `string` | `''` | no |
| `payload` | `TerminalApprovalPayload \| null` | `null` | no |
| `reason` | `string \| null` | `null` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<ITerminalApprovalTheme>` | — | no |
| `uid` | `string` | `'dcf-terminal-approval-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `cancelEvent` | `void` |
| `decideEvent` | `TerminalApprovalDecision` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

### `ngx-decaf-terminal-emulator`

Class `TerminalEmulatorComponent` · entry `@decaf-ts/for-angular/terminal`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `ariaLabel` | `string` | `''` | no |
| `className` | `string` | `''` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `fontFamily` | `string` | `''` | no |
| `fontSize` | `number \| undefined` | `undefined` | no |
| `locale` | `string` | `''` | no |
| `maxCols` | `number \| undefined` | `undefined` | no |
| `maxRows` | `number \| undefined` | `undefined` | no |
| `refreshing` | `boolean` | `false` | no |
| `scrollback` | `number` | `1000` | no |
| `uid` | `string` | `'dcf-terminal-emulator-${generateRandomValue()}'` | no |
| `writable` | `boolean` | `true` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `dataEvent` | `TerminalEmulatorDataEvent` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `resizeEvent` | `TerminalEmulatorResizeEvent` |

### `ngx-decaf-terminal-question`

Class `TerminalQuestionComponent` · entry `@decaf-ts/for-angular/terminal`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `className` | `string` | `''` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `locale` | `string` | `''` | no |
| `questions` | `TerminalQuestionItem[]` | `[]` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<ITerminalQuestionTheme>` | — | no |
| `uid` | `string` | `'dcf-terminal-question-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `answeredEvent` | `TerminalQuestionResult` |
| `cancelEvent` | `void` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |

### `ngx-decaf-terminal-surface`

Class `TerminalSurfaceComponent` · entry `@decaf-ts/for-angular/terminal`.

**Inputs**

| Input | Type | Default | Required |
| --- | --- | --- | --- |
| `activeId` | `string \| null` | `null` | no |
| `className` | `string` | `''` | no |
| `disabled` | `boolean` | `false` | no |
| `enableDarkMode` | `boolean` | `true` | no |
| `interactions` | `TerminalInteractionSnapshot[]` | `[]` | no |
| `locale` | `string` | `''` | no |
| `refreshing` | `boolean` | `false` | no |
| `theme` | `Partial<ITerminalSurfaceTheme>` | — | no |
| `title` | `string` | `''` | no |
| `uid` | `string` | `'dcf-terminal-surface-${generateRandomValue()}'` | no |

**Outputs**

| Output | Type |
| --- | --- |
| `answerEvent` | `TerminalAnswerSubmission` |
| `cancelEvent` | `TerminalCancelRequest` |
| `localeChange` | `string` |
| `refreshingChange` | `boolean` |
| `selectEvent` | `string` |

<!-- api:end -->

## More

See the [approval README](../../../src/terminal/components/terminal-approval/README.md), the [emulator README](../../../src/terminal/components/terminal-emulator/README.md), the [question README](../../../src/terminal/components/terminal-question/README.md) and the [surface README](../../../src/terminal/components/terminal-surface/README.md).
