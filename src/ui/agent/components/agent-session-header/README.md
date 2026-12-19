# DcfAgentSessionHeaderComponent

## What it is

`DcfAgentSessionHeaderComponent` (`ngx-decaf-agent-session-header`) is the session header bar of the
agent harness. It renders the session title and optional subtitle, a gated status chip and a gated
menu button, and exposes two projection regions (leading and actions) for host content.

## Consumer API

```html
<ngx-decaf-agent-session-header
  titleKey="agent.session.title"
  [subtitle]="'3 messages'"
  status="running"
  [showMenu]="true"
  (menu)="openSessionMenu()"
>
  <span agentSessionHeaderLeading>Session icon</span>
  <span agentSessionHeaderActions>Share</span>
</ngx-decaf-agent-session-header>
```

| Name                | Default                                   | Purpose                                                          |
| ------------------- | ----------------------------------------- | ---------------------------------------------------------------- |
| `className`         | `''`                                      | Caller classes joined to the theme root slot in `elementClass`.  |
| `uid`               | generated `dcf-agent-session-header-<id>` | Unique component instance id.                                    |
| `locale`            | `''`                                      | Application locale (model input).                                |
| `refreshing`        | `false`                                   | Refreshing state (model input).                                  |
| `enableDarkMode`    | `true`                                    | Follows the shared dark palette class through `NgxMediaService`. |
| `title`             | `''`                                      | Explicit title; used when `titleKey` does not resolve.           |
| `titleKey`          | `''`                                      | i18n key of the title.                                           |
| `titleFallback`     | `'Session'`                               | Last resort title when neither the key nor `title` resolves.     |
| `subtitle`          | `''`                                      | Optional subtitle; rendered only when non-empty.                 |
| `status`            | `'idle'`                                  | `AgentSessionStatus` = `idle` / `running` / `done` / `error`.    |
| `showStatus`        | `true`                                    | Shows the status chip.                                           |
| `showMenu`          | `false`                                   | Shows the menu button.                                           |
| `menuLabelKey`      | `agent.session.menu`                      | i18n key of the menu accessible name.                            |
| `menuLabelFallback` | `'Session actions'`                       | Fallback menu label.                                             |
| `menu`              | —                                         | Emits when the menu button is clicked.                           |

Computed members: `statusLabelKey` (`agent.session.status.<status>`) and
`statusLabelFallback` (`Idle` / `Running` / `Done` / `Error`).

Projection markers: `agentSessionHeaderLeading`, `agentSessionHeaderActions`.

Structure hooks: `data-slot` attributes `root`, `leading`, `row`, `title-cluster`, `title`,
`subtitle`, `status` (with `data-status="<status>"`), `status-dot`, `status-label`, `actions` and
`menu` (on the inner button).

## Behavior contracts

- The title resolves through the key plus fallback pair: `titleKey` through
  `AgentTranslateFallbackPipe`, falling back to the explicit `title` and then `titleFallback`.
- The subtitle renders only when a non-empty `subtitle` is supplied.
- The status chip renders while `showStatus` is true, carries `role="status"` and
  `data-status="<status>"`; the status dot selects its colour classes from `statusDot[status]`.
- The chip label resolves through `statusLabelKey` with `statusLabelFallback` as the fallback.
- The menu button is an `ngx-decaf-button` rendering while `showMenu` is true; its inner button
  exposes the translated accessible name through `aria-label` and emits `menu` on click.
- `enableDarkMode` toggles the shared dark palette class through `NgxMediaService`; `false` ignores
  the media signal.

## Gotchas

- Status text is never a literal: `statusLabelKey` plus `statusLabelFallback` are the only source,
  so adding a status member requires a fallback branch, a `statusDot` entry and a translated key.
- Every visual slot lives in `theme.ts` as Tailwind utilities with `dark:` pairs from the palette
  tokens; the stylesheet keeps only `:host` geometry.
- Projection regions render always, but their content only appears when the marker attributes are
  present on projected elements.

## Testing

```bash
npm run test:fast -- --include='**/agent-session-header.component.spec.ts'
```

The spec renders the header for real and proves the title precedence, subtitle gating, every status
state, the menu contract, both projection regions, the theme root slot with the `elementClass`
join and the dark palette toggle through the DOM.
