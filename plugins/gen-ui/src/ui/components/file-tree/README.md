# DcfHarnessGenUiFileTreeComponent (`ngx-decaf-harness-gen-ui-file-tree`)

Draws the `file-tree` node of Gen UI: folders that open and close, and files.

```html
<ngx-decaf-harness-gen-ui-file-tree [items]="node.items" />
```

| Member | Default | Contract |
|:--|:--|:--|
| `items` | `[]` | Input; `GenuiFileTreeNode[]`: `name`, optional `type` (`file` or `dir`), optional `children`. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | as in the sibling renderers | `IDecafComponent` surface; `enableDarkMode` puts the dark palette class on the host. |

## Behaviour (do not regress)

- The tree starts open. A click, Enter or Space on a folder closes or opens it; the state is local and sends nothing.
- An item is a folder with `type: 'dir'`, with children, or with a `children` list and no `type`. A folder without children
  is an empty folder: same row, no list below.
- A file row is plain text: no button, no focus, no action. No menu, rename, upload, drag or link: the names are not on disk.
- The closed folders are kept by position (`0/2/1`), never by name, because siblings may have the same name. The set is not
  reset when `items` changes, so a closed folder stays closed while a longer list streams in.
- Children are read down to `GENUI_LIMITS.maxTreeDepth` levels below the root. An item with a blank or
  missing `name` takes its `label`, the alias the server guard accepts; without both it is skipped with its children.

## Look

Copied from the tree of the Files tab (`plugins/files/src/ui/components/tab/theme.ts`), with nothing imported from that
plugin: change both when the row changes. Differences: every file has the same `file` icon with no colour by type, and the
focus outline takes `--dcf-harness-color-brand-primary`, the rule of the skill `harness-ui-components`.

`rowHost` stretches the inner `div` of `ngx-decaf-button`; without it the name is not cut with an ellipsis.

Hooks: `data-slot` `root`, `row` (with `data-type` `dir` or `file`), `name` and `sublist`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/gen-ui/src/ui/components/file-tree/*.spec.ts'
```
