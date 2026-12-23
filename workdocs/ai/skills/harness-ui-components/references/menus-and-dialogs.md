# Menus and dialogs

## Menu

Model: `src/ui/harness/open-with/open-with-button.component.html` and its `theme.ts`. Only the content
changes; keep the slots `panel`, `item`, `itemIcon`, `itemFallback`, `itemLabel`, `divider` and
their classes.

```html
<ngx-decaf-dropdown
  [isOpen]="open()"
  [id]="menuId"
  [ariaLabel]="'harness.x.menu.aria' | translate"
  [baseClassName]="theme.panel"
  (closeEvent)="open.set(false)"
>
  <button type="button" role="menuitem" [class]="theme.item" (click)="handleRename()">
    <span [class]="theme.itemFallback" aria-hidden="true"><ngx-decaf-icon name="pencil" size="small" /></span>
    <span [class]="theme.itemLabel">{{ 'harness.x.menu.rename' | translate }}</span>
  </button>
  <div [class]="theme.divider" role="separator"></div>
</ngx-decaf-dropdown>
```

- The trigger is `ngx-decaf-button` with `ariaHasPopup`, `ariaExpanded` and `ariaControls`.
- A destructive item is last, after a divider, in the error colour.
- A context menu also opens from the keyboard and stays inside the window.

## Selector with search

Model: `plugins/chat/src/ui/components/model-selector` (html and `theme.ts`: `panelPopover`,
`panelSearchWrap`, `panelSearchField`, `panelDivider`, `panelList`, `panelRow`): search on top, list
with the current one checked, divider, actions. Copy the pattern; do not change that component.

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
