# DcfHarnessChatNavigationComponent

`ngx-decaf-harness-chat-navigation` renders a rail of short horizontal marks in the trailing gutter of a
chat container, one mark per user message. Hovering or focusing a mark shows a preview card to
its left with the message title and the following reply preview; activating a mark emits
`navigate` so the host can scroll its transcript. The component is purely presentational: it
owns no scrolling, active tracking or transcript access.

## Consumer API

Import `DcfHarnessChatNavigationComponent` from `@decaf-ts/harness-chat/ui`.

| Member | Kind | Purpose |
| --- | --- | --- |
| `items` | input signal | `ChatNavigationItem[]` in transcript order; an empty list renders nothing; the host decides when the rail is worth showing. |
| `activeId` | input signal | Id of the active mark; drives `aria-current="true"` and the active mark styling. |
| `navigate` | output | Emits the item id when a mark is activated by click, Enter or Space. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | component contract signals | Shared Decaf component values. |

`ChatNavigationItem` is `{ id: string; title: string; preview: string }`; `preview` is plain
text and may be empty (the preview card then shows only the title).

## Behavior contracts

- Rhythm: one mark per item at a fixed 10 px pitch; each mark line is 20 x 2 px. The inactive
  line scales to 60% in the muted token; the active line is full width in the foreground token.
- Visibility: renders whenever it has items (the workspace chat mounts it only after the
  configured number of turns), at 50% opacity until hovered or focused. The host (`:host`) is `display: none` until
  the nearest `@container` ancestor is at least 900 px wide, which keeps the rail hidden when
  the right panel leaves only a narrow gutter at 1440 px and at 390 px.
- Preview card: shown while a mark is hovered or focused; hidden when the pointer leaves and
  focus leaves; does not change `activeId`. It is 300 px wide, max-height 100 px, padding
  `10px 12px`, 14 px radius, elevated harness surface; the title is one truncated line at 13 px
  medium and the reply preview is clamped to three lines at 12 px muted, 4 px below.
- Accessibility: every mark is a native `button` rendered by `ngx-decaf-button` with the
  translated accessible name `Jump to message N: <title>`, `aria-current="true"` on the active
  mark, visible focus outlines and reduced-motion handling on transitions.

## Gotchas

- Do not regress `data-testid="chat-navigation-mark"` on the inner button, `chat-navigation` on
  the rail and `chat-navigation-preview` on the card; the workspace walks select them.
- The component host is a full-height flex column (`position: absolute`, `pointer-events: none`)
  that centres the rail; mount it inside a positioned wrapper of the transcript area.
- The 900 px container threshold encodes the usable gutter beside the centred 768 px column; a
  narrower container hides the rail instead of overflowing the column.
- Preview cards are `pointer-events-none` so moving toward them cannot steal the mark hover.

## Verification

The workspace walks cover the rail at wide and 390 px, hidden states (one item, right panel
open), the preview card geometry and clamps, click/Enter/Space navigation, active tracking on
scroll, hover/focus not changing the active mark and reduced-motion transitions.

Spec: `navigation.component.spec.ts`, run with `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`.
