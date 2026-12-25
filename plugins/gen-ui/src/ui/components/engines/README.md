# DcfHarnessGenUiEnginesComponent

`ngx-decaf-harness-genui-engines` lists the lazily installed rendering engines of the Gen UI
settings: Mermaid, Three.js and MapLibre, with its control stylesheet.

## Behaviour

- The fixed list (`plugins/gen-ui/src/shared/engines.ts`) pins each archive by version and
  SHA-512 and keeps only its listed files. Nothing is downloaded from the package of the
  application; the plugin starts the install when it is turned on and the list shows every job.
- Each row shows size, host, licence and state (`Not installed`, `Installing` with progress and
  step, `Installed`, `Damaged`, `Failed` with its reason). Cancel stops the running job; Remove
  deletes the installed files; a damaged engine offers Install again.
- The list follows the `genui.engines` live stream (its present job first, then every change); while
  the tab rides on HTTP it reads `GET /genui/engines/job`. A 404 means the Gen UI plugin is off and
  the list says so.
- `GENUI_ENGINES_TRANSPORT` is the injection token; the root default is
  `DcfHarnessGenuiEnginesService`.

## Testing

```bash
npm run test:frontend -- '../../../plugins/gen-ui/src/ui/components/engines/*.spec.ts'
```
