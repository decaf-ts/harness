# Which component to use, and when to create one

## How to search

1. **On the screen.** Run the application, open the screen and the ones beside it, and name what you
   see that looks like what you need. Find its component from the page: the custom tag in the
   inspector (`ngx-decaf-...`), or its text in `src/frontend/src/assets/i18n/en.json` and then the key in
   the templates.
2. **In the harness.** `plugins/*/src/ui` and what belongs to no plugin in `src/ui` (the frozen
   `@harness/stories/*` and `@harness/testing/*`). Shared components live in `plugins/core/src/ui` (`@decaf-ts/harness-core/ui/common` or
   `@decaf-ts/harness-core/ui`; slots in `@decaf-ts/harness-core/ui/slots`; undrawn components in
   `plugins/core/src/ui/undrawn`):

```bash
grep -rhoE 'selector: ?["'"'"'][^"'"'"']+' src/ui plugins/*/src/ui --include=*.component.ts | sort -u
grep -rln 'ngx-decaf-dropdown' src/ui plugins/*/src/ui --include=*.html   # who already uses a base
```

3. **In the library.** `@decaf-ts/for-angular` and its entries (`code-editor`, `terminal`, `diagrams`,
   `charts`, ...); `decaf-angular` holds the component map. Each component has a README: read it. An
   input that is not there does not exist.

Similar is enough: if the element is the same and only the content changes, use it. Read its template
and `theme.ts` to see what it already does before saying that it does not serve.

## What serves for what

| Need | Use |
|:--|:--|
| Context menu, row menu, small list of actions | `ngx-decaf-harness-menu` (`@decaf-ts/harness-core/ui`), the shared menu: [menus and dialogs](./menus-and-dialogs.md) |
| Selector with search, list and actions (model, effort, branch) | the panel of `plugins/chat/src/ui/components/model-selector`, copied |
| Large panel that holds other content (form, list, preview, graph) | `ngx-decaf-dialog` (`DcfDialogComponent`) of `@decaf-ts/for-angular`; its body block is `ngx-decaf-dialog-section` |
| Confirm or alert | `presentModalConfirm` / `presentModalAlert` of the library |
| Button, input, select, badge, tabs, search bar, empty state, progress, toast, upload | the library ones |
| Settings page | skill `harness-settings` |
| Markdown, code block | `ngx-decaf-harness-markdown` (`@decaf-ts/harness-core/ui/markdown`; optional `linkHandler(url)` returns `true` when it took a pressed link), `ngx-decaf-harness-chat-code-block` |
| Diff | `plugins/core/src/ui/components/artifact-diff` (inline or split, wrap, gutter bar, line action and footer slot) |
| Mermaid | `genui-mermaid` |
| Code editor, terminal | `ngx-decaf-code-editor`, the library terminal emulator |
| Tab in the right panel | `@panel` with `slot: "sidebar.right.pane.tab"` (skill `harness-plugin`, "Where each side registers"); to open it from outside, `requestRightPanelEntry` |

## The ladder

| Case | Do |
|:--|:--|
| The base does it | use it |
| The base exists and lacks something | **wrap it**: its element inside our template, our part on top. No class inheritance |
| The missing thing is useful in any application | name it in the report as a change for the library; do not fork it here |
| No base exists | a new component. **Tell the owner before writing it**: name, what it shows, why nothing fits |

A wrapper keeps receiving the fixes of the base:

```html
<!-- card.component.html -->
<div [class]="theme.root">
  <div [class]="theme.header">...ours: title, actions...</div>
  <ngx-decaf-base [value]="value()" (changeEvent)="handleChange($event)" />
</div>
```

`decaf-angular-overrides` also lists class extension as its last option: here the wrapper comes first.

Do not rewrite a component that works to make it follow this page. Do not extract a shared base
from two that work, unless asked.
