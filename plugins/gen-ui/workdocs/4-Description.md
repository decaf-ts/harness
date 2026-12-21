### Description

GenUI for the decaf harness: declarative inline UI through the ```decaf-ui fence, interactive components, an action loop back to the model, and the genui skill

GenUI for the decaf harness: declarative, interactive UI emitted inline in an
assistant reply through the ```decaf-ui fence.

This package ports the audit-required surface of upstream
`@changfenhuang/dsh-genui` 0.16.0 (SAA-2026 verdict: CLEAN). It ships the
fence-teaching prompt sections, the `genui` skill, the shared spec guard, the
`render_ui` and `validate_decaf_ui` model tools, the turn-boundary fence-repair
loop, the action relay, and the `/genui` HTTP surface. The Angular renderer is
published separately as `@decaf-ts/for-angular/gen-ui`.

## Enable

The plugin is allowlist-gated. Add the package name to the harness plugin
allowlist and restart (or enable it from `POST /plugins/:id/enable`):

```bash
PLUGINS__ENABLED__0=@decaf-ts/harness-genui
```

## Configuration

All keys are nested under `genui` and use the usual `GENUI__...` override
syntax:

| Key | Default | Meaning |
|:--|:--|:--|
| `genui.fence.section` | `full` | `full`, `minimal`, or `false` |
| `genui.fence.feedback` | `true` | Enqueue one repair turn when a fence cannot render |
| `genui.tools.renderUi` | `true` | Register `render_ui` |
| `genui.tools.validate` | `true` | Register `validate_decaf_ui` |
| `genui.actions.enabled` | `true` | Accept `POST /genui/actions` |
| `genui.assets.enabled` | `true` | Serve lazy engine assets |
| `genui.assets.directory` | `dist/assets` | Flat `.js` files inside the plugin package |
| `genui.surface.enabled` | `true` | Register the `/genui` controller |

## Wire use

- The model writes a ```decaf-ui`` block whose body is a JSON component tree.
- `validate_decaf_ui` is a pure local pre-flight check; `render_ui` renders a spec
  in the tool row and carries the repaired spec in `meta.presentationMeta`.
- A rendered interaction posts to `POST /genui/actions` with
  `{ sessionId, name, payload }`; the relay appends a durable `genui/action`
  event and enqueues `[genui-action] <name> <payload>` exactly as the composer
  would, so the model receives it as ordinary user input with provenance.
- Lazy engine bundles are fetched from `GET /genui/assets/:file?rev=...`.

## Develop

```bash
npm --workspace @decaf-ts/harness-genui run build
```

The guard, fence parser, and skill text come from the audited commit
`90c3617`; any upstream change requires a fresh audit before re-vendoring.
