# DcfAgentComposerShellComponent

## What it is

`DcfAgentComposerShellComponent` (`ngx-decaf-agent-composer-shell`) is the composer card of the
agent harness. It wraps one `ngx-decaf-harness-chat-composer` in a themed card and surrounds it with four
projection slots (accessory, dock, tools, footer) plus an optional notice and a permissions trigger.

## Consumer API

```html
<ngx-decaf-agent-composer-shell
  [(value)]="draft"
  [running]="running"
  [showPermissions]="true"
  [permissionsActive]="permissionsOpen"
  (send)="submit($event)"
  (stop)="cancel()"
  (permissionsOpen)="togglePermissions()"
>
  <ngx-decaf-button agentComposerTools>Attach</ngx-decaf-button>
  <span agentComposerFooter>Token budget</span>
</ngx-decaf-agent-composer-shell>
```

Import `AgentComposerSlotDirective` from `@harness/agent` in the consumer component so the
marker directives register; without it projected elements are not detected as slots.

| Name                       | Default                                     | Purpose                                                                |
| -------------------------- | ------------------------------------------- | ---------------------------------------------------------------------- |
| `className`                | `''`                                        | Caller classes joined to the theme root slot in `elementClass`.        |
| `uid`                      | generated `dcf-agent-composer-shell-<id>`   | Unique component instance id.                                          |
| `locale`                   | `''`                                        | Application locale (model input).                                      |
| `refreshing`               | `false`                                     | Refreshing state (model input).                                        |
| `enableDarkMode`           | `true`                                      | Follows the shared dark palette class through `NgxMediaService`.       |
| `value`                    | `''`                                        | Composer draft text.                                                   |
| `running`                  | `false`                                     | Running state; reaches the composer and sets `data-running="true"`.    |
| `disabled`                 | `false`                                     | Disables the inner composer.                                           |
| `placeholder`              | `null`                                      | Composer placeholder.                                                  |
| `minRows`                  | `1`                                         | Minimum composer rows.                                                 |
| `maxRows`                  | `6`                                         | Maximum composer rows.                                                 |
| `notice`                   | `''`                                        | Literal notice text, rendered when `noticeKey` is missing.             |
| `noticeKey`                | `''`                                        | i18n key of the notice; `translateFallback` falls back to `notice`.    |
| `showPermissions`          | `false`                                     | Shows the permissions trigger and the tools row.                       |
| `permissionsActive`        | `false`                                     | Reflected through `aria-pressed` and the active theme slot.            |
| `permissionsLabelKey`      | `agent.composer.permissions`                | i18n key of the permissions label.                                     |
| `permissionsLabelFallback` | `Permissions`                               | Fallback label when the key is missing.                                |
| `send`                     | —                                           | Emits the composer's send payload.                                     |
| `stop`                     | —                                           | Emits when the composer is stopped.                                    |
| `valueChange`              | —                                           | Emits the composer draft on every change.                              |
| `slashQuery`               | —                                           | Emits the active slash-command query, or `null`.                       |
| `permissionsOpen`          | —                                           | Emits when the permissions trigger is clicked.                         |

Computed members: `elementClass` (root slot plus `className`), `accessory`, `dock`, `tools`,
`footer` (resolved slot hosts), `hasAccessory`, `hasDock`, `hasTools`, `hasFooter`, `hasNotice`,
`showsToolsRow` (permissions shown or tools projected).

Projection markers: `agentComposerAccessory`, `agentComposerDock`, `agentComposerTools`,
`agentComposerFooter`.

Structure hooks: `data-slot` attributes `root`, `notice`, `dock`, `card`, `accessory`, `editor`,
`tools`, `tools-slot`, `permissions` (on the inner button) and `footer`. The root carries
`data-running="true"` while running.

## Behavior contracts

- Exactly one `ngx-decaf-harness-chat-composer` renders, inside the card region, between the dock and the
  footer.
- `value`, `running`, `disabled`, `placeholder`, `minRows` and `maxRows` forward to the composer;
  `send`, `stop`, `valueChange` and `slashQuery` forward back out unchanged.
- The accessory, dock, tools and footer regions render only when an element carrying the matching
  marker attribute is projected; the shell resolves the projected hosts before `<ng-content>`
  renders.
- The notice renders while `notice` or `noticeKey` is set, with `role="status"`; the label resolves
  through `translateFallback` with the key first.
- The tools row renders when `showPermissions` is true or a tools slot is projected. The permissions
  trigger is an `ngx-decaf-button` exposing `aria-pressed` on its inner button and switching between
  the `permissions` and `permissionsActive` theme slots.
- `enableDarkMode` toggles the shared dark palette class through `NgxMediaService`; `false` ignores
  the media signal.

## Gotchas

- Every visual slot lives in `theme.ts` as Tailwind utilities with `dark:` pairs from the palette
  tokens. The stylesheet keeps only `:host` geometry and one irreducible `::ng-deep` block that
  flattens the embedded chat composer (`.dcf-chat-composer`, `[data-action='send'] button`), which
  is a child component whose utilities the host cannot reach. Do not add presentation rules to the
  stylesheet outside that block.
- The marker slots are read through `AgentComposerSlotDirective`; a consumer that projects
  `agentComposer*` elements without importing the directive gets no slot region.

## Testing

```bash
npm run test:fast -- --include='**/agent-composer-shell.component.spec.ts'
```

The spec renders the shell for real and proves the composer forwarding, every output, the notice,
the permissions trigger, the four projection slots, the theme root slot with the `elementClass`
join and the dark palette toggle through the DOM.
