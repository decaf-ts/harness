# DcfHarnessChatGoalBarComponent

`ngx-decaf-harness-chat-goal-bar` (`DcfHarnessChatGoalBarComponent`) is the goal strip docked above
the message composer. It shows the current goal's phase label, objective and actions; creating a
goal remains on `/goal`.

## Inputs and outputs

| Name | Type | Default | Purpose |
| --- | --- | --- | --- |
| `goal` | `HarnessChatGoal \| null \| undefined` | `undefined` | Goal snapshot and optional process-local activation. `undefined` (loading), `null` (absent) and `complete` render nothing. |
| `activation` | `GoalActivation \| undefined` | — | Process-local activation override; absent falls back to `goal.activation`. |
| `onEdit` | `(objective: string) => Promise<unknown>` | required | Replaces the objective (compare-and-set on the shown goal). |
| `onPause` | `() => Promise<unknown>` | required | Pauses an armed active goal. |
| `onResume` | `() => Promise<unknown>` | required | Resumes a paused, blocked or active-disarmed goal. |
| `onClear` | `() => Promise<unknown>` | required | Clears the current goal. |
| `theme` | `Partial<IHarnessChatGoalBarTheme>` | — | Theme override merged over `harnessChatGoalBarTheme`. In the chat it carries the dock look and strips the inner card. |
| `shownChange` | `boolean` output | — | Emits whether the strip is currently drawn (a visible goal is present); the chat hides its dock box with it. |

## Behaviour

- The strip renders a goal glyph (`target`), the translated phase label (`Ongoing Goal`,
  `Inactive Goal`, `Paused Goal`, `Blocked Goal`), the wrapped objective and icon actions in the
  order edit, clear, pause/resume. A blocked goal carries its `blockedReason.message` as the strip
  `title`.
- An active-armed goal offers pause; an active-disarmed, paused or blocked goal offers resume. While
  activation is unknown an active goal keeps a disabled pause after edit and clear.
- Edit swaps the strip for a linked `ngx-decaf-label` and `ngx-decaf-text-area` prefilled with the
  objective. Enter saves, Shift+Enter adds a line, IME composition does not save, Escape cancels,
  and a blank draft keeps Save disabled. The form stays open with the draft on a rejected save.
- Clear suppresses the strip until the projection catches up; a new goal identity resets the local
  edit, error and suppression state.
- Rejected mutations show inline in a `role="alert"` while the goal stays visible; rapid clicks are
  single-flighted and controls are disabled while an action is pending.
- Standalone the card is `ngx-decaf-card` with `size="blank" [borders]="true"`; all colours and radii
  come from harness tokens and the card surface. Inside the chat the strip sits in the shared dock box
  and the chat passes a theme override that strips the card surface, border, radius, shadow and
  horizontal padding. The objective wraps whole so it never scrolls horizontally on narrow widths.

Spec: `goal-bar.component.spec.ts`, run with `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`.
