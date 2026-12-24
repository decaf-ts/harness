# DcfHarnessGenUiIconComponent (`ngx-decaf-harness-gen-ui-icon`)

Draws the `icon` node of Gen UI: one of the 749 icons of the OpenAI Apps SDK UI set.

```html
<ngx-decaf-harness-gen-ui-icon name="Nodes" tone="info" [size]="24" [tile]="true" label="Cluster" />
```

| Member | Default | Contract |
|:--|:--|:--|
| `name` | required | Exact name of `skills/genui/ICON-NAMES.md`: case matters, no aliases. |
| `tone` | - | `info`, `success`, `warning`, `danger`, `muted`; anything else takes the colour of the text around. |
| `size` | `20` | Drawn at the nearest of 16, 20, 24 and 32 px. |
| `tile` | `false` | Rounded square plate, 14 px larger than the icon, tinted with its colour. |
| `label` | - | Accessible name (`role="img"`); without one the icon is hidden from assistive technology. |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | as in the sibling renderers | `IDecafComponent` surface. |

## Behaviour (do not regress)

- 64 icons (`data/icon-data.ts`) come with the renderer. Another name of `data/icon-names.ts` loads
  `data/icon-data-full.ts` (about 1 MB) once for the whole page, through the only `import()` of that file. Never import it
  statically: `tests/unit/frontend/gen-ui/icon-data-is-lazy.test.ts` refuses it.
- A neutral dot stands for a name still loading, one that failed to load, and one out of the set. A name out of the set
  loads nothing.
- Names are looked up as own keys: the model writes them, and `constructor` is a name like any other.
- The drawing is made of `path`, `rect` and `circle` with bound attributes, never `innerHTML`. The spec draws the 749 icons
  and compares every attribute with the data.

The data is generated and keeps its MIT notices (`THIRD_PARTY_NOTICES.md` of the plugin). Seven icons had a fixed colour
in the source (Business, Jira, Mcp, ParentControl, Resend, SettingsCircle, SidebarMenuMobileBadgeCutout); here every
icon has one colour, that of its tone.

`button.icon` and `badge.icon` are not names of this set: they are a text or an emoji, drawn by the node as it is.

Hooks: `data-slot` `root` (with `data-tone`), `glyph` and `dot`.

## Spec

```bash
npm run test:frontend -- '../../../plugins/gen-ui/src/ui/components/icon/*.spec.ts'
```
