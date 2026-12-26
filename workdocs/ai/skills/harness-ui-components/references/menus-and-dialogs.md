# Menus and dialogs

## Menu

Use `ngx-decaf-harness-menu` (`@decaf-ts/harness-core/ui`; from `src/ui`, `@decaf-ts/harness-core/ui/menu`, else the import is a cycle); never copy Open with or write rows, place or keys by hand. The
caller gives the rows (`IHarnessMenuItem[]`): icons or images, danger, separators, checked rows, a box beside a row with
`children`, one second action a row. Inputs, events and keys: `plugins/core/src/ui/components/menu/README.md`. First user:
`plugins/files/src/ui/components/tab/`. Menus not yet on it stay as they are until a task asks.

```html
<ngx-decaf-harness-menu
  [open]="!!menu()"
  [point]="menu()?.point ?? null"
  label="harness.x.menu.label"
  [items]="items()"
  (selectEvent)="run($event)"
  (closeEvent)="menu.set(null)"
/>
```

- Right click: `harnessMenuPoint(event)` gives `point`, for the `contextmenu` event and for Shift+F10 or the ContextMenu key.
- Under a button: `anchor` instead of `point`; the trigger is `ngx-decaf-button` with `ariaHasPopup`, `ariaExpanded` and
  `ariaControls` (the `uid` of the menu).
- A destructive item is last, after a separator, with `danger`.

## Selector with search

Model: `plugins/chat/src/ui/components/model-selector` (html and `theme.ts`: `panelPopover`,
`panelSearchWrap`, `panelSearchField`, `panelDivider`, `panelList`, `panelRow`): search on top, list
with the current one checked, divider, actions. For a new one use `ngx-decaf-harness-menu` with `searchable`; do not change that component.

## Confirmation

```ts
const modal = await presentModalConfirm({ title, message, translatable: false, role: 'delete', ... }, undefined, this.injector);
await modal.present();
const { role } = await modal.onDidDismiss();
if (role === 'confirm') this.remove(item);
```

Full example: `requestDelete` in
`src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.ts`. Never
`window.confirm`, never own dialog markup.

When something can be lost:

- The text names what is lost (unsaved changes, commits that exist only there), not only "are you sure".
- After the answer, check the target again: the branch, file or workspace may have changed while the question was open. If it
  did, do nothing and say so.
- The request carries what the user accepted to lose; the server looks again and refuses any other loss.

## Large panel

`<ngx-decaf-harness-modal [(open)]="open" [title]="..." size="large">` with the content projected.
It is not for a yes or no question.
