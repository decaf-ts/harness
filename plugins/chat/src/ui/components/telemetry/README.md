# DcfHarnessChatTelemetryComponent

`ngx-decaf-harness-chat-telemetry` has two presentation variants. The default `strip` variant is a
disclosure for telemetry rows supplied by the caller and performs no I/O. The `turn` variant
renders one turn's timer header, injected-context panel, expandable producer bodies and
failed-turn error block. It is presentational only: the host folds the turn and supplies it.

## Consumer API

Import `DcfHarnessChatTelemetryComponent` from `@decaf-ts/for-angular/agent`.

| Member | Kind | Purpose |
| --- | --- | --- |
| `theme` | input signal | Partial `IChatTelemetryTheme` merged over the defaults with `mergeTheme`. |
| `variant` | input signal | `'strip'` (default, unchanged DOM) or `'turn'`. |
| `turn` | input signal | `ChatTelemetryTurn` rendered by the `turn` variant; `null` renders nothing. |
| `roundtrips`, `open`, `title` | input signals | Strip variant rows, controlled expanded state and optional heading override. |
| `toggle` | output | Strip variant: emits the expanded state after each trigger activation. |
| `retryEvent` | output | Turn variant: emits when Retry is activated on a failed turn. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | component contract signals | Shared Decaf component values. |

`ChatTelemetryTurn` carries `status` (`live` | `completed` | `stopped` | `failed`), `startedAt`,
optional `durationMs`, `entries: TurnPanelEntry[]` (from `@decaf-ts/harness/shared`) and an
optional `error` message.

## Rendering and accessibility

- Strip variant: trigger through `ngx-decaf-button` with accessible name, `aria-expanded` and
  `aria-controls` forwarded to the inner button; rows keep run id, duration, node counts, status,
  replay marker, errors, token metadata, trace data and runtime context when present. Durations
  use milliseconds below one second and one decimal second otherwise; timestamp pairs are used
  when `durationMs` is absent.
- Turn variant: a borderless header line in the look of the skill row of the chat (`text-sm`, muted,
  `gap-2`, same hover and focus) with a chevron and
  the label `Working for Ns` while live (1000 ms tick) or `Completed in <duration>`, `Stopped`,
  `Failed` once settled; durations format through `formatTurnDuration` (`1s`, `3s`, `1m 5s`,
  `1h 2m`). When the turn has no panel entries (no injected context and no Input, Thinking, Usage
  or Request rows) the chevron is hidden and `aria-expanded` / `aria-controls` are omitted while
  the timer label remains. A visually hidden `role="status" aria-live="polite"` region announces
  only the status words (`Working`, `Completed`, `Stopped`, `Failed`) once each.
- Activating the header toggles the panel (`aria-expanded` / `aria-controls`); the panel contains
  a collapsible "Injected context" group with one row per injected entry in log order labelled
  `Injected context · <producer>` followed by the remaining non-tool turn entries in log order
  (`Input`, `Thinking` for reasoning, `Usage` and `Request` for a recorded `request/header`).
  The group and entry rows are lines in the header style, indented under it, with the chevron after
  the text; the group count is an `ngx-decaf-badge`. Activating a row expands an `ngx-decaf-card`
  with the title on top — `<producer> · loaded` for injected entries or the entry title for the other
  rows — and a focusable monospace `pre` (`max-h-52`, `overflow: auto`, `tabindex="0"`) showing the
  entry text or its stringified data; a second
  activation collapses it. Each body starts collapsed. Tool rows stay inline in the assistant
  message and are not repeated in the panel.
- Failed turns render an `ngx-decaf-card` alert under the header with the translated danger title and
  icon, the provider message (or `harness.workspace.turn.error_unknown`) in the same monospace block
  and, at the bottom, a Retry button wired to `retryEvent`.
- All controls are keyboard operable with a visible focus ring; hover/chevron transitions are
  suppressed under `prefers-reduced-motion`, and the injected context column uses the
  `--dcf-harness-*` tokens in both palettes.
- Strip translations live under `component.agent.chat_telemetry`; the turn variant uses the
  `turn.*` keys plus injected-context labels from `harness.workspace.turn.*`.

## Do not regress

- Preserve `durationMs` precedence and ignore invalid or incomplete timestamp pairs.
- Keep optional metadata absent when the row provides no corresponding values.
- Keep the empty result in `ngx-decaf-empty-state` and keep row errors as alerts.
- Keep the `strip` variant's DOM output unchanged and keep the `theme` input merging over the
  default theme.
- Keep the timer header's accessible expanded state on turns with entries and keep the single
  live-region element; an entry-less turn renders only the timer label.
- Card surfaces need `h-auto!` on host and `.dcf-card`: the workspace chat page stretches every card.
- Give a body card its `aria-controls` target through `uid`: the card host binds `id` from `uid` and overwrites `[id]`.
- Keep tool entries out of the turn panel; they stay inline in the assistant message.
- The monospace font of the body panel comes from the component stylesheet selector
  `[data-slot='turn-pre']` and
  `[data-slot='error-message']`; the app-wide universal font rule overrides `font-mono`.

## Verification

`chat-telemetry.component.spec.ts` preserves all 13 upstream tests and adds the eight generic
component checks, and covers the `turn` variant rows, cards, badge and failed state. `src/stories/agent/chat-telemetry.stories.ts` ports collapsed, expanded,
single-run and empty states, with Controls, status coverage and dark mode.
