# HarnessDecisionsComponent (`ngx-decaf-harness-decisions`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Rich decision cards for the harness chat transcript (`plugins/core/src/ui/components/decisions`, entry
`@decaf-ts/harness-core/ui`). Each decision renders as one card that states the
question, lists its options as a radiogroup with consequence and estimate text, marks the
recommendation and the recorded choice, and — while pending — lets the person mark an option
(choosing is not answering), approve the marked one and discuss. Settled cards are read-only
and auditable. The board drawer uses it for the open question of a task. Purely presentational: the host supplies decisions and
reacts to the intents. Styling comes from `harnessDecisionsTheme` (`theme.ts`); the component
implements `IDecafComponent`, carries `@Dynamic()` and OnPush, and follows the media
service's dark palette.

## Consumer API

```html
<ngx-decaf-harness-decisions
  [decisions]="decisions"      <!-- readonly HarnessDecision[]; default [] -->
  [loading]="false"            <!-- while an answer is in flight; disables approve -->
  [className]="extra"          <!-- appended to the root slot -->
  (choose)="onChoose($event)"  <!-- { id: string; option: string } -->
  (discuss)="onDiscuss($event)"<!-- decision id, pending cards only -->
  [enableDarkMode]="true"      <!-- follows NgxMediaService.isDarkModeSignal() when true -->
/>
```

| Member | Default | Contract |
| --- | --- | --- |
| `decisions` | `[]` | Input; decisions rendered in array order. |
| `loading` | `false` | Input; while true the approve button is disabled and carries `aria-busy`. |
| `choose` | - | Output `{ id, option }`; emitted by the main approve button with the decision id and the marked option label. |
| `discuss` | - | Output `string`; emitted with the decision id, pending cards only. |
| `uid` | Generated | Unique `IDecafComponent` instance identifier. |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `className` | `''` | Caller classes appended to the root theme slot. |
| `elementClass` | Computed | Root slot plus caller classes. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

`HarnessDecision` is exported from the entry:

```ts
interface HarnessDecision {
  id: string;
  kind: 'question' | 'approval';
  question: string;
  header?: string;
  options: { label: string; consequence?: string; estimate?: string }[];
  recommendation?: string;
  chosen?: string;
  status: 'pending' | 'answered' | 'approved' | 'rejected' | 'cancelled';
  decidedBy?: string;
  createdAt?: number;
}
```

## Decision, option and status rules

- The empty input renders the explicit empty state with count `0`; no card is fabricated.
- The status pill paints the pass tone for `answered` and `approved`, the fail tone for
  `rejected` and `cancelled`, and the neutral base for `pending`. The card's left accent
  follows the same status mapping (`pending` brand, settled success or danger).
- `kind` paints the question or approval tone; `question` reads `harness.chat.decisions.needed`
  (`Decision needed`) and any other kind value renders as stored. The status pill reads
  `harness.chat.decisions.pending` / `answered` for those two statuses and the raw value
  otherwise.
- Options render in array order with A/B/C badges inside `role="radiogroup"`; each option
  button carries `role="radio"` and `aria-checked`. An option is `chosen` when its label
  equals `decision.chosen` and `recommended` when it equals `decision.recommendation`; the
  badge turns active for the marked or chosen option and the recommendation badge renders
  inline. A pending card starts marked on its recommendation (when there is one and it is an
  option), and with none nothing is marked until the person picks one.
- Choosing is not answering: clicking an option only marks it (`aria-checked` moves, `choose`
  is not emitted). The main approve button emits `choose` with the marked label and reads
  `harness.chat.decisions.approve` (`Approve "{label}"`), disabled while `loading()` or while
  nothing is marked. Discuss (`fill="outline"`, `size="small"`) emits `discuss`; approve is the
  primary action (`color="primary"`, `size="small"`). Marking a settled card changes nothing;
  settled cards disable every option and hide both actions and the chosen line renders when
  `decision.chosen` is set.
- A settled card with a `chosen` label renders the chosen line with the optional
  `decidedBy` actor; a settled card without a choice renders no chosen line.
- `header` and per-option `consequence`/`estimate` render only when present.

## i18n keys

The component translates through `DcfTranslatePipe`; the keys are library-owned:

| Key | Use |
| --- | --- |
| `harness.chat.decisions.title` | Header title |
| `harness.chat.decisions.recommended` | Recommendation badge |
| `harness.chat.decisions.discuss` | Discuss action |
| `harness.chat.decisions.approve` | Main approve button (`{label}`) |
| `harness.chat.decisions.needed` | Kind text of a `question` |
| `harness.chat.decisions.pending` | Status text of a pending card |
| `harness.chat.decisions.answered` | Status text of an answered card |
| `harness.chat.decisions.chosen` | Chosen line prefix |
| `harness.chat.decisions.empty` | Empty state |

Single-brace `{label}` interpolation needs `I18nParser` as the translate parser
(`provideTranslateParser(I18nParser)`), which the application provides. An unknown status or
kind value other than `question` renders as stored (the host owns the data).

## data-testid contract (do not regress)

| testid | Element |
| --- | --- |
| `chat-decisions` | Root section (also carries the caller classes). |
| `chat-decisions-count` | Decision count. |
| `chat-decision-<id>` | One card with `data-status` = decision status. |
| `chat-decision-status-<id>` | Status pill of the card. |
| `chat-decision-option-<id>-<index>` | One option `ngx-decaf-button` host (inner button `role="radio"`, `aria-checked`, `disabled` when settled). |
| `chat-decision-option-index-<id>-<index>` | A/B/C badge of the option (`aria-hidden`). |
| `chat-decision-discuss-<id>` | Discuss button, pending cards only. |
| `chat-decision-approve-<id>` | Main approve button, pending cards only (`disabled` while `loading()` or nothing marked). |
| `chat-decision-chosen-<id>` | Chosen line, settled cards with a choice only. |
| `chat-decisions-empty` | Empty state with `role="status"`. |

The options list is `role="radiogroup"` with `role="presentation"` items; every option,
Discuss and Approve render through `ngx-decaf-button` (`[unstyled]`, `(clickEvent)`, default
`type="button"`) and keep their visible focus ring. `HarnessInnerAriaDirective` writes the
radio role and `aria-checked` onto the inner native button.

## Gotchas

- **The dark palette comes from the media service, not from CSS alone.** Without the
  `IDecafComponent` effect the `dark:` utilities never match; the effect toggles
  `dcf-palette-dark` on the host (asserted by the spec).
- **Keep every data-testid and the `data-status` attribute.** The story `play` functions and
  downstream verification query them; the theme-contract spec asserts the slots through
  this DOM.
- **Every visual class comes from `theme.ts`** — the root keeps the stable non-BEM
  `dcf-harness-decisions` selector and state slots are complete class strings. Do not
  reintroduce BEM hooks or the old `.dc-*` selectors.
- **State variants are complete class strings, never appended to the base slot.** A chosen
  option uses `optionChosen` INSTEAD of `option`, and an active A/B/C badge uses
  `optionIndexActive` INSTEAD of `optionIndex`. Stacking both put competing `bg-*`/`dark:bg-*`
  utilities on one element and the compiled CSS order decided the winner (the chosen success
  surface never painted in light, and the dark active badge painted a dark background with dark
  text, contrast 1.10:1). The spec's cascade test pins the single-state contract against
  `src/assets/core.css`.
- **No off-palette hex and no `color-mix` literals.** Colors come from the Tailwind palette
  utilities in `theme.ts`, each with its `dark:` counterpart.
- **The approve output is the answer, not the option click.** A consumer reacts to `choose`,
  which fires only from the approve button with the marked label; never emit on an option click.

## Spec

```bash
npm run test:fast -- --include='**/harness-decisions*.spec.ts'
```

`harness-decisions.component.spec.ts` proves the empty/pending/settled behaviors, the A/B/C
badges, marking vs approving (with and without a recommendation), both outputs, `loading`, every theme slot and map key through the DOM, the `IDecafComponent`
surface and the dark palette reaction; `plugins/core/src/ui/components/decisions/harness-decisions.stories.spec.ts`
proves the story contract.
