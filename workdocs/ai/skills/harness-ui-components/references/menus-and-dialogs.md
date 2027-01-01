# Menus and dialogs

## Menu

Use `ngx-decaf-harness-menu` (`@decaf-ts/harness-core/ui`; from `src/ui`, `@decaf-ts/harness-core/ui/menu`, else the import is a cycle); never write rows, place or keys by hand. The
caller gives the rows (`IHarnessMenuItem[]`): icons or images, danger, separators, checked rows, a box beside a row with
`children`, one second action a row. Inputs, events and keys: `plugins/core/src/ui/components/menu/README.md`. The first user was
`plugins/files/src/ui/components/tab/`; the git changes tab, browser more-options menu, providers pane, open-in-app split button,
workspace selector and the sessions list row and view menus use it too. A menu the component does not fit stays hand-written
with the reason: browser site permissions (origin header), git branch selector (dirty count, notices, unfiltered actions and it
stays open on failure), chat model selector (panes, provider tray, switches), sessions workspace selector (path search, own
empty state and focus model), palette (swatches), approval selector (descriptions and note) and message-actions overflow
(custom icons, data attributes and backdrop).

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
- A row's `key` is one letter (the first letter of its English name, the same in every language): the menu draws it
  at the end of the row in the muted `key` slot, hides it from the accessible name and names it with
  `aria-keyshortcuts`. While the menu is open, that letter with no Ctrl, Alt or Meta runs the enabled row of the
  focused level as a click does (a row with `children` opens its box with the focus in it; a searchable menu
  leaves the letter to the field). Keys used by the conversation menu: O, N, P, U, R, F, E, A, D.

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
`plugins/workspaces/src/ui/components/harness-workspaces-list/harness-workspaces-list.component.ts`. Never
`window.confirm`, never own dialog markup.

When something can be lost:

- The text names what is lost (unsaved changes, commits that exist only there), not only "are you sure".
- After the answer, check the target again: the branch, file or workspace may have changed while the question was open. If it
  did, do nothing and say so.
- The request carries what the user accepted to lose; the server looks again and refuses any other loss.

## Large panel

`<ngx-decaf-dialog [(open)]="open" [title]="..." size="large">` of `@decaf-ts/for-angular` with the content projected.
It is not for a yes or no question. Its buttons go in `<div dcfDialogFooter>` with no class, Cancel first:
the dialog aligns them to the end. Long content goes in `<ngx-decaf-dialog-section>`.
