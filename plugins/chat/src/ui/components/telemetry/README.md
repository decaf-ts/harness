# DcfHarnessChatTelemetryComponent

`ngx-decaf-harness-chat-telemetry` has two presentation variants. The default `strip` variant is a
disclosure for telemetry rows supplied by the caller and performs no I/O. The `turn` variant
renders one turn's timer header, injected-context panel and expandable producer bodies. A failed
turn only reads `Failed` here: the chat draws its failure row, with the reason and Retry. It is presentational only: the host folds the turn and supplies it.

## Consumer API

Import `DcfHarnessChatTelemetryComponent` from `@decaf-ts/harness-chat/ui`.

| Member | Kind | Purpose |
| --- | --- | --- |
| `theme` | input signal | Partial `IChatTelemetryTheme` merged over the defaults with `mergeTheme`. |
| `variant` | input signal | `'strip'` (default, unchanged DOM) or `'turn'`. |
| `turn` | input signal | `ChatTelemetryTurn` rendered by the `turn` variant; `null` renders nothing. |
| `roundtrips`, `open`, `title` | input signals | Strip variant rows, controlled expanded state and optional heading override. |
| `toggle` | output | Strip variant: emits the expanded state after each trigger activation. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | component contract signals | Shared Decaf component values. |

`ChatTelemetryTurn` carries `status` (`live` | `completed` | `stopped` | `failed`), `startedAt`,
optional `durationMs` and `entries: TurnPanelEntry[]` (from `@decaf-ts/harness/shared`).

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
  only the status words (`Working`, `Completed`, `Stopped`) once each. It says nothing of a failure,
  which the `role="alert"` of the chat's failure row announces.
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
- All controls are keyboard operable with a visible focus ring; hover/chevron transitions are
  suppressed under `prefers-reduced-motion`, and the injected context column uses the
  `--dcf-harness-*` tokens in both palettes.
- Strip translations live under `component.agent.chat_telemetry`; the turn variant uses the
  `turn.*` keys.

## Do not regress

- Never draw a failure card or a Retry here: the chat has the only one (`../chat/README.md`, Failed turn).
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
- The app-wide universal font rule overrides `font-mono`: the mono font of the body panel, the run id,
  the trace id and the JSON block comes from the selectors of the component stylesheet.

## Verification

`telemetry.component.spec.ts` preserves all 13 upstream tests and adds the eight generic
component checks, and covers the `turn` variant rows, cards, badge and the failed turn without a card. `src/stories/agent/chat-telemetry.stories.ts` ports collapsed, expanded,
single-run and empty states, with Controls, status coverage and dark mode.
