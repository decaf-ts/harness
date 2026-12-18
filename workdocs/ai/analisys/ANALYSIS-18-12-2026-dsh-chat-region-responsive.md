# dsh chat region responsive analysis

Date: 2026-12-18. Reference (read-only): `DSH` = `/home/demerson/development/saaskit/harness/dsh`,
`ENG` = `/home/demerson/development/saaskit/harness/engine/packages/client` (the conversation shell and
composer live in `ENG/ui-conversation`, `ENG/ui-chat` and `ENG/ui-layout`; dsh mounts them). Target:
`workspace-chat` (`WorkspaceChatComponent`), the `main` slot of the Workspace page.

## 1. Reference behaviour (source-derived)

### 1.1 Shell columns and side panels

- Three-column frame grid: sidebar | center (`CENTER_MIN = 400px`) | rightbar
  (`ENG/ui-layout/src/client/columns.ts:11,55-64`; `ENG/ui-layout/src/client/AppFrame.tsx:319`).
- Sidebar width: default `280px`, drag clamp `264-420px`; closed icon rail `56px`
  (`ENG/ui-layout/src/client/columns.ts:13-19`). Rightbar: min `300px`, default `45%` of viewport,
  max `70%`; it shrinks and loses its track before the center drops below `400px`
  (`ENG/ui-layout/src/client/columns.ts:27-31,60-63`).
- Viewport `< 1024px`: sidebar auto-collapses to the rail
  (`SIDEBAR_AUTO_COLLAPSE`, `ENG/ui-layout/src/client/columns.ts:22-25`;
  `ENG/ui-layout/src/client/AppFrame.tsx:191,195`). Viewport `< 768px`: sidebar becomes an overlay
  drawer with a mask and no rail (`SIDEBAR_DRAWER_BREAKPOINT`,
  `ENG/ui-layout/src/client/columns.ts:20-21`; `ENG/ui-layout/src/client/AppFrame.tsx:193,209,320-337`;
  `ENG/ui-layout/src/client/AppFrame.module.css:300-358`).
- The dsh mobile plugin overrides the frame below `1024px`: grid becomes
  `minmax(0, 1fr) 0 0`, the sidebar is an absolute slide-over drawer (`max-width: 92vw`), and the
  center takes every pixel (`DSH/src/mobile/client/mobile/mobile.css.ts:56,81,119-122`;
  breakpoint `DSH/src/mobile/client/mobile/MobileNavOverlay.tsx:30`). Mobile toggles/FAB render only
  below `1024px` and are hidden at `>= 1024px`
  (`DSH/src/mobile/client/mobile/MobileNavToggle.module.css:21,39`;
  `DSH/src/mobile/client/mobile/MobileNavOverlay.module.css:67,92`).

### 1.2 Conversation column and transcript

- Content width axis: `clamp(680px, 64% of the conversation column, 880px)`, or a persisted drag
  preference clamped to `[640px, column - 176px]`
  (`ENG/ui-conversation/src/client/skeleton/ConversationRoot.module.css:550-554`;
  `ENG/ui-conversation/src/client/skeleton/ConversationWidthControls.tsx:24-28`).
- Composer card cap = content width + `32px`; embedded occurrences cap at
  `min(100% - 16px, 912px)` (`ConversationRoot.module.css:555,593`).
- Transcript scrollport: full-bleed scroll, padding `16px` vertical and
  `composer-side-clearance + 16px` horizontal (`side clearance` = `16px` desktop, `8px` embedded),
  so the column stays `32px` narrower than the input card on narrow viewports; the message column is
  `width: 100%`, `max-width: var(--dsh-chat-content-width)`, centered (`margin: 0 auto`)
  (`ENG/ui-chat/src/client/chat/ChatView.module.css:41,79-86`;
  `ConversationRoot.module.css:556-557,594-595`).
- Active phase: sticky composer seat at the bottom of the scrollport with a `36px` transparent-to-base
  fade and `z-index: 9` (`ConversationRoot.module.css:659-694`); hero phase centers the composer
  (`ConversationRoot.module.css:741-752,782-786`).
- Header tabs: padding-left drops from `8px` to `0` below `768px` viewport
  (`ConversationRoot.module.css:228-232`); header action gap drops to `8px` at container `<= 460px`
  (`ConversationRoot.module.css:178-182`).

### 1.3 Composer card and toolbar

- Root padding `0 16px 4px` (side clearance `16px`); card max-width
  `var(--dsh-composer-card-max-width)` = content width + `32px` (`912px` cap), centered
  (`ENG/ui-conversation/src/client/skeleton/InputBar.module.css:2-11,54-86`;
  `ConversationRoot.module.css:555`).
- Draft input: `min-height 36px` docked (`52px` hero), `14px` line height 24, max height `336px`
  (14 lines) and scrolls inside the card
  (`InputBar.module.css:145-151,186-202,257-259`; `ConversationRoot.module.css:431`).
- Toolbar `.row`: `display: flex`, `flex-wrap: wrap`, `justify-content: space-between`, `gap: 12px`,
  `padding: 4px 8px 8px`, `container-type: inline-size`; tools/modes gaps `12px`; trailing group
  `margin-left: auto`, `gap: 12px` so it re-anchors right when it wraps
  (`InputBar.module.css:273-321`). Below container width `560px` all three gaps drop to `8px`
  (`InputBar.module.css:324-330`). Mode chips hide their text label (icon only) when the row container
  is `<= 460px` (`ENG/ui-permission-presets/src/client/PermissionSelect.module.css:93-97`).
  The model trigger collapses its label to icon-only whenever the expanded controls exceed the row
  width (measured by `ResizeObserver`, `data-model-compact`), and wraps as a last resort
  (`ENG/ui-conversation/src/client/skeleton/control-row-layout.ts:13-25`;
  `InputBar.module.css:288-291,312-321`). Attach and send/stop are `32px` circles
  (`InputBar.module.css:333-345,393-408`).

## 2. Width table

| Viewport width | Shell / side panels | Chat column width | Transcript padding / message column | Composer card and toolbar |
| --- | --- | --- | --- | --- |
| `<= 480` | `< 768`: sidebar overlay drawer, no rail; `< 1024`: mobile override removes rail (dsh) | full frame width | padding `32px` each side; column `width: 100%` (the `680px` clamp floor is capped by availability) | card `frame - 32px`; toolbar wraps when needed; group gaps `8px` (card/row container `<= 560px`), mode labels icon-only (`<= 460px`), model icon-only |
| `481-768` | same drawer mode up to `767`; at `768` engine switches from drawer to auto-collapsed rail, dsh mobile override still drawer (`< 1024`) | full width (dsh) | padding `32px`; column `min(available, 680px)` | card max `712px` (`680 + 32`) or `frame - 32px`; single-row toolbar, gap `8px` under container `560px` |
| `769-1024` | `< 1024`: dsh mobile removes rail, drawer; engine native would show `56px` rail | full width (dsh override) | padding `32px`; column `clamp(680px, 64% of column, 880px)`; at `1024` -> `680px` | card `712px` max; toolbar single row, gap `12px` once card `> 560px` |
| `1025-1440` | sidebar expanded `280px` (drag `264-420`); rightbar track when open: default `45%`, min `300px`, removed before center `< 400px` | `frame - sidebar - rightbar` (min `400` with rightbar); e.g. `1280` open rightbar -> `424px`, no rightbar -> `1000px` | padding `32px`; column `clamp(680px, 64%, 880px)` capped by availability (`392px` at `424` column, `680px` at `1000`) | card `column - 32px` when column `< 680px`, else `content + 32px` (`712-774px`); toolbar single row with `12px` gaps (`8px` squeezed) |
| `> 1440` | same as above; rightbar default `45%` (e.g. `864px` at `1920`), sidebar `280px` default | `frame - sidebar - rightbar`; e.g. `1920` no rightbar -> `1640px` | column reaches the `880px` ceiling above `1375px` column width; centered | card reaches `912px` ceiling; toolbar single row |

## 3. Our side (`workspace-chat`) and implementation

- Shell-owned pieces are out of this task: our shell uses a `768px` narrow drawer breakpoint
  (`src/frontend/src/app/components/shell/root-shell.component.ts:264,413`) and a page container with
  `30px`/`15-40px` padding. The chat region cannot change side panels; it reacts to its own width.
- `workspaceChatTheme.root` is a Tailwind `@container` (inline-size query container) with the shell
  offsets subtracted from `100dvh` (`134px`, `198px` at `<= 768px`) so the transcript scrolls inside
  the card and the composer stays docked at the bottom.
- Transcript projectional is wrapped in `messageColumn`: centered,
  `max-width: clamp(680px, 64cqw, 880px) + 2.5rem`, `px-5` (with the transcript's `p-3` totals the
  `32px` side padding). The library conversation keeps its card chrome.
- Composer wrapper centers the card (`px-4 pb-1 pt-2`); the card max-width is
  `clamp(680px, 64cqw, 880px) + 2rem`. The composer form is a container; its direct action row wraps
  (`flex-wrap`), uses `12px` group gap, and drops to `8px` under container `560px`; the trailing group
  re-anchors with `ml-auto` when wrapped; the start group wraps its icon controls. All toolbar
  controls are already icon-only (hit targets `>= 36px`, send `40px`).
- Verified in the real app at `360, 768, 1024, 1280, 1920` (800px height): chat heights `602, 602,
  666, 666, 666px` (no page overflow, composer fully visible); message column widths `264, 642, 558,
  524, 787px`; composer card widths `298, 676, 592, 558, 819px`; action gap `8px` at card/content
  container `<= 560px` and `12px` otherwise; `flex-wrap: wrap` on the action row at every width.
