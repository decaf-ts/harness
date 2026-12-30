# DcfHarnessGenUiEnginesComponent

`ngx-decaf-harness-genui-engines` lists the lazily installed rendering engines of the Gen UI
settings: Mermaid, Three.js and MapLibre, with its control stylesheet.

## Behaviour

- The fixed list (`plugins/gen-ui/src/shared/engines.ts`) pins each archive by version and
  SHA-512 and keeps only its listed files. Nothing is downloaded at start; drawings install
  their own engine on first use, and this screen can still install, cancel and remove engines.
- Each row shows size, host, licence and state (`Not installed`, `Installing` with progress and
  step, `Installed`, `Damaged`, `Failed` with its reason). Cancel stops the running job; Remove
  deletes the installed files; a damaged engine offers Install again.
- The list follows the `GenuiEngine` update item `all` through the updates entry: an update with no
  piece reads `GET /genui/engines/job`, a piece gives the whole job, and a piece that arrives during
  a read wins. A 404 means the Gen UI plugin is off and the list says so.
- `GENUI_ENGINES_TRANSPORT` is the injection token; the root default is
  `DcfHarnessGenuiEnginesService`.

## Testing

```bash
npm run test:frontend -- '../../../plugins/gen-ui/src/ui/components/engines/*.spec.ts'
```
