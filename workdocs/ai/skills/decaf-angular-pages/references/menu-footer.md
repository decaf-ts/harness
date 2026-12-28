# Menu footer

Side menu (`ngx-decaf-menu`, `ngx-decaf-imenu`, `ngx-decaf-shell`) supports sticky bottom footer area; stays visible while primary items scroll. Two ways to populate it:

## 1. Flag routes or items (`footer: true`)

Mark route `menu` metadata in `AppRoutes` (or `IDcfMenuItem` entries, top-level or nested) with `footer: true`:

```typescript
@uipage<DcfPageComponent>({
  path: 'settings',
  menu: { label: 'menu.settings', icon: 'ti-settings', footer: true },
})
settings!: IDcfUiRouteConfig;
```

- `builMenu` copies `menu.footer` onto generated `IDcfMenuItem`.
- Menu keeps single tree for `filterHandler`, active-route highlighting (`aria-current`), group open
state, element IDs, ARIA keyboard traversal (`ArrowUp`/`ArrowDown`/`Home`/`End` cross between main and footer items; projected `menuFooter` controls keep own keys).
- Rendering splits `mainItems` (scrollable `<nav>`) and `footerItems` (sticky `.dcf-menu-footer`,
max 50% height with internal scroll), lifting nested `footer: true` items to footer and dropping any group left without children.
- In collapsed rail, footer items hide labels, show icons only, revealing labels on hover or keyboard
focus like main items.

## 2. Custom footer component or projected content

Custom content in `menuFooter` slot replaces fallback `footer: true` items. When neither `menuFooter` content nor `footer: true` items present, no footer area renders.

### Via `DcfShellComponent` configuration

Pass `footer` to `provideDecafMenu` (or `provideDecafRoutes(AppRoutes, { menu: { footer } })`):

```typescript
import { Component, inject } from '@angular/core';
import { NgxMenuService, provideDecafMenu } from '@decaf-ts/for-angular';

@Component({
  standalone: true,
  template: `
    <div class="px-3 py-2 text-theme-sm">
      @if (!menuService.collapsed()) {
        <span>Signed in as Ada</span>
      }
    </div>
  `,
})
export class AppMenuFooterComponent {
  protected readonly menuService = inject(NgxMenuService);
}

// app.config.ts
provideDecafMenu({ footer: AppMenuFooterComponent });
```

Shell renders configured component with `ngComponentOutlet` inside `menuFooter`. No inputs passed; inject `NgxMenuService` (`collapsed()`, `fixed()`) or style against `:host-context(.dcf-collapsed)`.

### The demo app's footer

The app's sticky footer is `AppMenuFooterComponent` (`src/app/components/menu-footer/`), wired once through `provideDecafMenu({ handlers: { filter: appMenuFilter }, footer: AppMenuFooterComponent })` in `src/app/app.config.ts`. It renders a logout button: the app has no auth service — login records the username with `setOnWindow('loggedUser', username)` (`src/app/handlers/LoginHandler.ts`), and the button clears the same window key to `undefined` and navigates to `/login` through the Angular `Router`. The window flag is not a signal, so the button is ALWAYS visible (no reactive login state). Menu groups that belong to the primary navigation (e.g. the builders group) sit in the MAIN menu block with no `footer: true` — the sticky footer holds only this component.

### Standalone menu projection

Project any element carrying `menuFooter` directly inside `<ngx-decaf-menu>` or `<ngx-decaf-imenu>`:

```html
<ngx-decaf-imenu contentId="main-content">
  <ngx-decaf-logo menuHeader />
  <app-menu-footer menuFooter />
</ngx-decaf-imenu>
```

## Replacing the item list (`menuMain`)

A direct child carrying `menuMain` replaces the menu item list inside the scrolling `<nav>`; header
and footer stay. With nothing projected (or an `@if` that is off) the item list renders as usual.
Through the shell, it is a direct child of `<ngx-decaf-shell>`; on a standalone menu, of the
`<ngx-decaf-menu>` / `<ngx-decaf-imenu>`.

```typescript
@Component({
  selector: 'app-root',
  imports: [DcfShellComponent, IonRouterOutlet],
  template: `
    <ngx-decaf-shell>
      <div menuMain class="px-3">Custom panel</div>
      <div main class="flex h-full"><ion-router-outlet /></div>
    </ngx-decaf-shell>
  `,
})
export class AppComponent {}
```

- Arrow/Home/End navigation of the menu ignores projected `menuMain` content; its controls keep
  their own keys and tab order.
- The collapsed rail does not hide or restyle it: through the shell read `NgxMenuService.collapsed()`
  / `fixed()`, on a standalone menu read its own `[(collapsed)]` / `[(fixed)]`, or style with
  `:host-context(.dcf-collapsed)`.
- `main` on the shell replaces the outlet area as well and must bring its own `ion-router-outlet`;
  keep that element always present (`@if` off leaves the content empty).
