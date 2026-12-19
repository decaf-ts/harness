# DcfAgentSettingsDrawerComponent

## What it is

`DcfAgentSettingsDrawerComponent` (`ngx-decaf-agent-settings-drawer`) is the settings drawer of the
agent harness. When opened it renders a modal `aside` dialog with a title, a close button, one
`ngx-decaf-renderer` per supplied model, an empty state and a projected body region. The `drawer`
variant adds a clickable scrim; the `panel` variant renders the dialog in place without a scrim.

## Consumer API

```html
<ngx-decaf-agent-settings-drawer
  [open]="settingsOpen"
  [models]="[SettingsModel, 'AgentLimitsModel']"
  variant="panel"
  (openChange)="settingsOpen = $event"
  (dismiss)="onDismiss()"
>
  <p>Extra settings content</p>
</ngx-decaf-agent-settings-drawer>
```

| Name                 | Default                                    | Purpose                                                             |
| -------------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| `className`          | `''`                                       | Caller classes joined to the theme root slot in `elementClass`.     |
| `uid`                | generated `dcf-agent-settings-drawer-<id>` | Unique component instance id.                                       |
| `locale`             | `''`                                       | Application locale (model input).                                   |
| `refreshing`         | `false`                                    | Refreshing state (model input).                                     |
| `enableDarkMode`     | `true`                                     | Follows the shared dark palette class through `NgxMediaService`.    |
| `open`               | `false`                                    | Whether the drawer is rendered; nothing renders while false.        |
| `models`             | `[]`                                       | `AgentSettingsModel[]` = `string \| Model \| Type<Model>`.          |
| `variant`            | `'drawer'`                                 | `drawer` (scrim plus dialog) or `panel` (inline dialog).            |
| `titleKey`           | `agent.settings.title`                     | i18n key of the title and dialog accessible name.                   |
| `titleFallback`      | `'Settings'`                               | Fallback title.                                                     |
| `emptyKey`           | `agent.settings.empty`                     | i18n key of the empty state.                                        |
| `emptyFallback`      | `'No settings available'`                  | Fallback empty state.                                               |
| `closeLabelKey`      | `agent.settings.close`                     | i18n key of the close button name.                                  |
| `closeLabelFallback` | `'Close settings'`                         | Fallback close label.                                               |
| `openChange`         | —                                          | Emits `false` when the drawer closes.                               |
| `dismiss`            | —                                          | Emits when the drawer is dismissed (close button, Escape or scrim). |

Methods: `closeDrawer()` emits `openChange(false)` plus `dismiss`; `onDocumentKeydown(event)` owns
the Escape handling. Computed members: `elementClass` (root plus active variant and `className`),
`renderables` (models normalized for the renderer) and `hasModels`.

The body region projects arbitrary content after the rendered cards.

Structure hooks: `data-slot` attributes `root`, `scrim`, `header`, `title`, `close` (on the inner
button), `body`, `card`, `empty`. The dialog carries `data-variant="drawer|panel"`.

## Behavior contracts

- Nothing renders while `open` is false; the dialog, scrim and cards appear only when opened.
- The dialog is an `aside` with `role="dialog"`, `aria-modal="true"`, `data-variant` and the
  translated title as its accessible name.
- The close button is an `ngx-decaf-button`; its inner button receives focus when the drawer opens.
- `Escape` closes the drawer through a `document` keydown listener; the scrim click closes the
  `drawer` variant.
- Each model renders in its own card through `ngx-decaf-renderer`; an empty `models` list renders
  the translated empty state with `role="status"`.
- `elementClass` joins the theme root slot with the active `variant` classes and `className`.
- `enableDarkMode` toggles the shared dark palette class through `NgxMediaService`; `false` ignores
  the media signal.

## Gotchas

- The `document` keydown listener only acts while `open` is true, so a closed drawer never consumes
  Escape for the host page.
- A model class is instantiated with `{}` for the renderer; when the constructor throws, the drawer
  falls back to the class name string. Do not change that fallback: a model that requires
  constructor arguments would otherwise fail to render.
- Every visual slot lives in `theme.ts` as Tailwind utilities with `dark:` pairs from the palette
  tokens; the stylesheet keeps `:host` geometry and the `agent-settings-drawer-in` keyframes that
  the `drawer` variant references through an arbitrary animation utility (keyframes cannot be
  expressed as utilities).
- The drawer is not a focus trap: only the initial focus move is provided.

## Testing

```bash
npm run test:fast -- --include='**/agent-settings-drawer.component.spec.ts'
```

The spec renders the drawer for real and proves the closed state, the dialog semantics, the title
fallback, per-model rendering, the empty state, both close paths, the focus move, both variants,
the theme root slot with the `elementClass` join and the dark palette toggle through the DOM.
