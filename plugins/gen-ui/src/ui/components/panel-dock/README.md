# DcfHarnessGenUiPanelDockComponent (`ngx-decaf-harness-gen-ui-panel-dock`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The session panel dock of the gen-ui entry (`plugins/gen-ui/src/ui`, `@decaf-ts/harness-genui/ui`). A fence
whose spec carries `panel: true` publishes that spec to `GenuiPanelService` instead of rendering it
inline; the dock reads the published spec for its `context.sessionId` and renders it through
`DcfHarnessGenUiBlockComponent`, with a header (badge, title, close button) and a localized empty state. The
component takes its Tailwind class slots from `genuiPanelDockTheme` (`theme.ts`), implements
`IDecafComponent`, carries `@Dynamic()` and follows the media service's dark palette; its
stylesheet keeps only the host geometry.

## Consumer API

```html
<ngx-decaf-harness-gen-ui-panel-dock
  [context]="context"           <!-- GenuiRenderContext; default EMPTY_GENUI_CONTEXT -->
  (action)="onAction($event)"   <!-- GenuiActionRequest -->
  (openLink)="onLink($event)"   <!-- GenuiOpenLinkEvent -->
  (closed)="hidePanel()"        <!-- void -->
/>
```

| Member           | Default               | Contract                                                                          |
| ---------------- | --------------------- | --------------------------------------------------------------------------------- |
| `context`        | `EMPTY_GENUI_CONTEXT` | Input; session whose published panel spec is displayed.                           |
| `action`         | -                     | Output; re-emits every action fired by the docked block.                          |
| `openLink`       | -                     | Output; re-emits every validated link request from the docked block.              |
| `closed`         | -                     | Output; emitted after `close()` clears the session panel.                         |
| `title`          | Localized             | `panel.title` heading used when the published spec has no title.                  |
| `emptyText`      | Localized             | `panel.empty` text shown when the session has no panel.                           |
| `closeLabel`     | Localized             | `panel.close` accessible name of the close button.                                |
| `badge`          | Localized             | `panel.badge` text of the header badge.                                           |
| `spec`           | Computed              | `panels.forSession(context().sessionId)`; drives the render branches.             |
| `close()`        | -                     | Clears `panels.clear(context().sessionId)` then emits `closed`.                   |
| `uid`            | Generated             | `dcf-genui-panel-dock-<random>` `IDecafComponent` instance id.                    |
| `className`      | `''`                  | Caller classes appended to the root slot.                                         |
| `elementClass`   | Computed              | Root slot plus caller classes, bound on the root `aside`.                         |
| `locale`         | `''`                  | Shared `IDecafComponent` locale model.                                            |
| `refreshing`     | `false`               | Shared `IDecafComponent` refresh model.                                           |
| `enableDarkMode` | `true`                | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

## Behavior contract (do not weaken)

- **Published vs empty:** a published panel renders `<ngx-decaf-harness-gen-ui-block>` inside the body and
  re-emits both of its outputs upward. With no published panel the body renders the localized
  `emptyText` paragraph instead, never an error.
- **Title fallback:** the heading renders `spec()?.title ?? title`, so a spec without a title shows
  the localized `panel.title`.
- **Close:** clicking the close button calls `close()`, which clears the session
  panel in `GenuiPanelService` and then emits `closed` exactly once. The dock persists nothing.
- **Reactivity:** `spec` is a `computed` over the service signal, so a publish from a fence in any
  order re-renders the dock without a manual refresh.
- **i18n:** every visible label resolves through `panel.title`, `panel.empty`, `panel.close` and
  `panel.badge`; no raw string and no new key is added here.

## Class hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-panel` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------- |
| `root`            | `dcf-genui-panel` + `data-slot="root"` | Root `aside`, joined with `className`.     |
| `header`          | `data-slot="header"`  | Header row with its bottom rule.                              |
| -                 | `data-slot="badge"`   | Panel badge (`ngx-decaf-badge` host).                         |
| `title`           | `data-slot="title"`   | Title heading.                                                |
| -                 | `data-slot="close"`   | Close button (`ngx-decaf-button` host).                       |
| `body`            | `data-slot="body"`    | Body container around the block or empty state.               |
| `empty`           | `data-slot="empty"`   | Localized empty paragraph.                                    |

The badge and close button take their look from their library themes; colours in `theme.ts` are
palette utilities with `dark:` pairs, and the stylesheet keeps only host geometry.

## Dark palette

The `IDecafComponent` effect toggles `dcf-palette-dark` on the host from
`NgxMediaService.isDarkModeSignal()` inside `untracked`; the `dark:` variants of the theme follow it.

## Gotchas

- **The root hook is `dcf-genui-panel`, not `dcf-genui-panel-dock`.** Consumers select on the
  root hook and the `data-slot` attributes.
- **The dock reads the service signal through a computed.** A published panel renders reactively;
  do not snapshot the spec in a field or the panel goes stale.
- **`close()` clears the session panel, it does not hide the dock.** After a close the dock stays
  mounted and renders the empty state until the host hides it; emitting `closed` is how a host
  decides to unmount.
- **A stale `context.sessionId` finds no panel.** That renders the localized empty state, never an
  error; `close()` on an empty session still emits `closed`.
- **The frame and the text colours are the terminal look** (`ui/helpers/terminal-classes.ts`), used by `theme.ts`.

## Spec

```bash
npm run test:fast -- --include='**/panel-dock.component.spec.ts' --include='**/genui-visual-wiring*.spec.ts'
```

`panel-dock.component.spec.ts` proves the empty and published states, the title fallback, the
close clearing and emission, every theme slot through the DOM, the `IDecafComponent` surface and uid
default, the caller-class merge, the media-signal dark toggle, the engine registration and the
Portuguese labels. The dedicated story set under `src/stories/gen-ui/` pins the meta, args, exports.
