# DcfHarnessGenUiScene3dComponent (`ngx-decaf-harness-gen-ui-scene3d`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `scene3d` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`). A `scene3d` node carries a scene title, up to `GENUI_LIMITS.maxMeshes` meshes (`box`/`sphere`/`cone`/`cylinder`/`torus`, each with optional size, position, rotation and scale), an optional `background` color and an optional `ambient` light intensity. The component loads the Three.js engine lazily through `GenuiAssetLoaderService`, builds one scene with an ambient and a directional light plus a fixed-perspective camera, renders a single frame and replaces the host children with the renderer canvas.

## Consumer API

```html
<ngx-decaf-harness-gen-ui-scene3d [node]="node" />
```

| Member           | Default          | Contract                                                                          |
| ---------------- | ---------------- | --------------------------------------------------------------------------------- |
| `node`           | required         | Input `GenuiNode` carrying the validated `GenuiScene3D` payload.                  |
| `host`           | -                | Public `viewChild` of the `div#host` that receives the renderer canvas.           |
| `failed`         | `false`          | Signal; `true` when the engine load or the render threw.                          |
| `unavailable`    | `false`          | Signal; whether the last failure was the engine not being available yet.          |
| `loading`        | `true`           | Signal; the engine or scene is preparing.                                         |
| `failureText`    | `scene3d.failed` | Localized failure paragraph resolved at construction.                             |
| `loadingText`    | `scene3d.loading` | Localized preparing paragraph.                                                   |
| `retryText`      | `engine.retry`   | Localized Try again action shown after an engine failure.                         |
| `retry()`        | -                | Tries the same node again after the engine could not be prepared.                 |
| `title`          | -                | Callable reader of `node.title`; feeds the caption and the `aria-label`.          |
| `ngOnDestroy`    | -                | Disposes the renderer and clears it.                                              |
| `uid`            | Generated        | `IDecafComponent` instance id (`dcf-genui-scene3d-<random>`).                     |
| `className`      | `''`             | Caller classes appended to the root slot.                                         |
| `elementClass`   | Computed         | Root slot plus caller classes, bound on the host div.                             |
| `locale`         | `''`             | Shared `IDecafComponent` locale model.                                            |
| `refreshing`     | `false`          | Shared `IDecafComponent` refresh model.                                           |
| `enableDarkMode` | `true`           | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

## Render contract (do not regress)

- **Lazy engine.** `render` awaits `assets.load('three')`; no engine code is bundled and no
  asset is fetched by the spec (the spec and the story inject a stub loader).
- **Geometry.** The mesh list is sliced to `GENUI_LIMITS.maxMeshes` (5). The five shape
  branches keep their constructor arguments: box `(sx, sy, sz)`, sphere `(s, 24, 16)`,
  cone `(sx, sy, 24)`, cylinder `(sx, sx, sy, 24)`, torus `(sx, max(0.1, sy / 4), 16, 48)`.
- **Transforms.** Default position is `[index * 1.6 - (count - 1) * 0.8, 0, 0]`, default
  rotation `[0, 0, 0]`, default scale `[1, 1, 1]`; a numeric `size`/`scale` expands to a
  tuple and an explicit tuple is used as given.
- **Frame.** A `Scene`, a `Color` background when `background` is a string, a
  `PerspectiveCamera(45, width / height, 0.1, 1000)` at z 6 looking at the origin, a
  `WebGLRenderer({ antialias: true, alpha: true })`, an ambient light clamped to `0..2`
  (default `0.8`), a directional light `1.1` at `(3, 4, 6)`, one `renderer.render` and
  `failed` cleared. Dimensions fall back to 320 by 280 and are clamped to at least 1.
- **Failure.** A rejected load or a render error sets `failed` and the template swaps to
  the localized `scene3d.failed` paragraph with no canvas; a failed engine load also shows
  the `engine.retry` action. While loading, the template shows `scene3d.loading`.
- **Disposal.** `ngOnDestroy` calls `renderer.dispose()` and nulls the field; the spec
  proves it.
- **Engine colours.** Lights and material take the computed colour of two kit classes of the
  theme (`lightColor`, `meshColor`).

## Class and data hook contract (do not regress)

The root keeps the non-BEM `dcf-genui-scene` hook and palette utilities; every other element is
selected through a stable `data-slot` attribute (no BEM/state class hooks).

| Slot (`theme.ts`) | Hook / data attribute | Element                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------- |
| `root`            | `dcf-genui-scene` + `data-slot="root"` | Canvas host div, joined with `className`, `role="img"` and the title `aria-label` fallback `'3D scene'`. |
| `title`           | `data-slot="title"`   | Optional title `figcaption`.                                  |
| `empty`           | `data-slot="empty"`, `data-slot="loading"` | Localized failure and preparing paragraphs. |
| `retry`           | `data-testid="genui-scene3d-retry"` | Try again button shown after an engine failure. |
| `canvas`          | assigned in code      | Classes on the imperatively created WebGL canvas (`block h-full w-full`). |

## Gotchas

- **Keep the root hook and `data-slot` attributes stable.** Consumers, the component spec and
  the stories select on `dcf-genui-scene` and the `data-slot` values.
- **Layout and colours live as palette utilities in `theme.ts`.** The title, stage and failure
  steps are palette utility strings with `dark:` pairs; the stage keeps `bg-gray-50
  dark:bg-white/[0.06]` because the WebGL canvas is alpha-rendered. The stylesheet keeps only the
  host geometry and the dark palette mixin.
- **`host` is public.** The injected `ElementRef` used by the dark toggle is a separate
  member; do not replace the `viewChild` with it.
- **A node change re-renders into the same host.** The effect reads `node()`; the previous
  canvas is replaced, and the previous renderer is not disposed until destroy.

## Spec

```bash
npm run test:fast -- --include='**/scene3d*.spec.ts'
```

`genui-scene3d.component.spec.ts` proves the canvas render and engine calls, the background/ambient values, the `maxMeshes` cap, the five geometry branches and the default transforms, the localized failure state with no canvas, disposal on destroy, the node-change re-render, the title/aria fallback, the Portuguese failure, the three theme slots, the `IDecafComponent` surface and dark reaction, and the renderable registration.
