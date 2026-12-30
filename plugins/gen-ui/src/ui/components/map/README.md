# DcfHarnessGenUiMapComponent (`ngx-decaf-harness-gen-ui-map`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

The `map` renderer of the gen-ui entry (`src/gen-ui`, `@decaf-ts/for-angular/gen-ui`).
It draws a validated `GenuiMap` node in one of two modes:

- **Live map** – when `styleUrl` is set, the component loads the MapLibre engine through
  `GenuiAssetLoaderService` (script global, no npm dependency), mounts a real map in a
  fixed-height container and draws one marker per location. Clicking a marker writes the
  selection; selecting a location (marker or list) centers the camera on it.
- **Schematic fallback** – the previous offline renderer, unchanged: locations and routes
  are projected into a fixed `0 0 100 60` SVG view box, markers and the location list stay
  selectable, and the offline note renders below the list. It is the fallback when there is
  no `styleUrl`, no engine, an engine load failure or an engine without the expected global.

The selection is written into the caller-owned `GenuiBlockState`. Every colour resolves through the palette utilities with their `dark:` pairs; the schematic path makes no network request.

## Consumer API

```html
<ngx-decaf-harness-gen-ui-map [node]="node" [state]="state" styleUrl="<style-url>" />
```

| Member           | Default                     | Contract                                                                                                                                                                                        |
| ---------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node`           | required                    | Input `GenuiNode` narrowed to `GenuiMap` (`title`, `id`, `locations`, `routes`).                                                                                                                |
| `state`          | required                    | Input `GenuiBlockState`; holds the selected location id.                                                                                                                                        |
| `styleUrl`       | `''`                        | Style URL handed to MapLibre. Non-empty activates the live map; empty keeps the offline schematic. A URL string, never markup.                                                                  |
| `engineUrl`      | `''`                        | Optional absolute MapLibre engine script URL (for example a CDN build). Overrides the configured asset route; empty uses `GenuiAssetLoaderService`'s default. Only read when `styleUrl` is set. |
| `emptyText`      | Localized                   | `map.empty` text rendered when there are no locations.                                                                                                                                          |
| `offlineText`    | Localized                   | `map.offline` note rendered in the schematic fallback and after a failure.                                                                                                                      |
| `loadingText`    | Localized                   | `map.loading` note rendered while the live map prepares and mounts.                                                                                                                              |
| `retryText`      | Localized                   | `engine.retry` action rendered after the engine could not be prepared.                                                                                                                           |
| `retryEngine()`  | -                           | Tries the live map again after an engine failure.                                                                                                                                               |
| `canvasLabel`    | Localized                   | `map.canvas` accessible name of the SVG canvas / live map container.                                                                                                                            |
| `selectLabel`    | Localized                   | `map.select` accessible name of the location list.                                                                                                                                              |
| `title`          | Computed                    | Node `title`; renders the optional `figcaption`.                                                                                                                                                |
| `id`             | Computed                    | Node `id`: the block field that stores the selection.                                                                                                                                           |
| `selected`       | Computed                    | Current value of that field (`''` when unset).                                                                                                                                                  |
| `locations`      | Computed                    | Locations clamped to `GENUI_LIMITS.maxMapLocations`, in node order.                                                                                                                             |
| `points`         | Computed                    | Same locations projected into the schematic view box.                                                                                                                                           |
| `routes`         | Computed                    | Routes clamped to `GENUI_LIMITS.maxMapRoutes` / `maxMapRoutePoints`, as SVG point strings.                                                                                                      |
| `mapHost`        | Computed                    | `#mapHost` view child; present only while the live path is active.                                                                                                                              |
| `mapReady`       | `false`                     | The MapLibre map mounted and received its markers.                                                                                                                                              |
| `failed`         | `false`                     | The last engine attempt failed; the schematic is showing.                                                                                                                                       |
| `unavailable`    | `false`                     | The last failure was the engine not being available yet; Try again is shown.                                                                                                                     |
| `showMap`        | Computed                    | `styleUrl` is non-empty and the engine has not failed.                                                                                                                                          |
| `select(id)`     | -                           | Writes `id` into the block field named by the node `id`.                                                                                                                                        |
| `className`      | `''`                        | Caller classes appended to the root slot.                                                                                                                                                       |
| `uid`            | `dcf-genui-map-<generated>` | `IDecafComponent` instance id.                                                                                                                                                                  |
| `locale`         | `''`                        | Shared `IDecafComponent` locale model.                                                                                                                                                          |
| `refreshing`     | `false`                     | Shared `IDecafComponent` refresh model.                                                                                                                                                         |
| `enableDarkMode` | `true`                      | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal.                                                                                                               |
| `elementClass`   | Computed                    | Root slot plus caller classes, bound on the `figure`.                                                                                                                                           |

## Live map and fallback (do not regress)

- The live path is opt-in through `styleUrl`. Without it the component never calls the
  loader and keeps the original offline behaviour (zero network requests).
- The engine comes from `GenuiAssetLoaderService.load('maplibre', engineUrl || undefined)`;
  `GenuiAssetLoaderService` injects the script and resolves the `maplibregl` global.
  `engineUrl` points the same loader at another build (CDN) without adding a dependency.
  The story module is the only place in this repository that uses an external URL.
- MapLibre measures its container, so `theme.map` carries an explicit height; markers are
  native buttons created imperatively (`theme.pin`, because MapLibre accepts only an
  `HTMLElement` marker) with the location label as accessible name. The style classes are
  applied directly on the created element, so no `::ng-deep` rule is needed.
- The camera fits every location coordinate after mount (`fitBounds`, `maxZoom` 10) and
  flies to the selected location (`flyTo`, zoom 8).
- Routes render only in the schematic; the live path draws locations.
- Any failure (rejected load, incomplete global, missing container) disposes the partial
  map, sets `failed` and renders the schematic; nothing throws and the render never blocks.
  A rejected engine load also shows the `engine.retry` action; while loading, the note says
  the map is preparing. The stylesheet is requested after the engine is available so an
  install triggered by the drawing still brings `maplibre.css`.

## Offline projection and limits (do not regress)

- Longitude/latitude bounds come from every location and route coordinate; the spans
  fall back to `1` so coincident points never divide by zero.
- X maps into `4..96` and Y into `4..56` of the `0 0 100 60` view box.
- Locations are sliced to `GENUI_LIMITS.maxMapLocations` (50), routes to
  `maxMapRoutes` (8) and each route to `maxMapRoutePoints` (500). An oversized
  payload is clamped, never rejected.

## Selection state contract

- `selected()` reads `state.fields()` at the field named by the node `id`; without an
  `id` it stays `''` and clicks do not persist.
- Clicking a schematic marker (`g`), a live pin or a location-list option calls
  `select(id)`, which writes `state.setField(node.id, id)`. The selected marker/pin and
  list item carry their replacement slots (`markerSelected`, `pinSelected`,
  `itemSelected`) and `data-selected`; selecting the same location again writes the same
  value (idempotent).
- The list options are unstyled `ngx-decaf-button` controls; the selection state reaches the
  inner native button through `[ariaPressed]`, and `theme.item` / `theme.itemSelected`
  paint the hairline border, hover surface, focus-visible ring and selected tint plus accent
  border. The live pins also expose `aria-pressed`. The marker, its `<title>` and the list
  are the accessible path, the SVG is `role="img"` and the live container is a labelled
  `group`.

## i18n

Every visible string resolves through `map.empty`, `map.offline`, `map.loading`, `map.canvas`,
`map.select` and `engine.retry`; no raw enum on screen.

## Theme and data hook contract (do not regress)

`theme.ts` holds Tailwind class slots (palette utilities with `dark:` pairs); the component
stylesheet keeps only the `:host` geometry and the dark palette mixin. Stable data hooks:
`data-testid="genui-map-empty"`, `data-testid="genui-map-marker"` (with `data-selected`),
`data-testid="genui-map-note"`, `data-genui-map-pin` on the imperative live pins.

| Slot (`theme.ts`) | Element |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `root`            | Figure root (`dcf-genui-map` hook), joined with `className`.                                 |
| `title`           | Optional `figcaption`.                                                                       |
| `empty`           | Empty-state paragraph.                                                                       |
| `canvas`          | Schematic SVG canvas (`viewBox="0 0 100 60"`, `role="img"`).                                 |
| `surface`         | Schematic surface rectangle (palette `fill-*`/`stroke-*`).                                   |
| `route`           | Schematic route polyline.                                                                    |
| `marker`          | Schematic location marker group (carries the `<title>` label).                               |
| `markerSelected`  | Selected schematic marker paint (full replacement, flipped by `selected()`).                 |
| `map`             | Live MapLibre container (explicit height, framed).                                           |
| `pin`             | Live marker button base classes and accent fill.                                             |
| `pinSelected`     | Selected live pin (full replacement, amber fill and thicker ring).                           |
| `list`            | Location list layout.                                                                        |
| `item`            | Location list option, neutral `ngx-decaf-button` className.                                  |
| `itemSelected`    | Selected list option (full replacement: tinted surface plus accent hairline).                |
| `itemDesc`        | Location description line inside an option.                                                  |
| `note`            | Offline (fallback) or loading (live mount) note.                                             |
| `retry`           | Try again button shown after the engine could not be prepared.                               |

## Gotchas

- **Never rename the stable slots and data hooks.** The component spec, the palette spec and
  the story `play` functions select on the theme slots and the `data-*` hooks above.
- **Colours live in the palette utilities of `theme.ts`.** Every slot is a Tailwind class string with its `dark:` pair; a literal hex/rgb/oklch in a slot is a palette violation.
- **No `maplibre-gl` import.** The engine is a script global loaded by
  `GenuiAssetLoaderService`; only the minimal local interfaces in the component type it.
  Adding the npm package is a dependency decision, not a component fix.
- **The live pins are created imperatively** because MapLibre needs an `HTMLElement` marker.
  Their classes come straight from `theme.pin` / `theme.pinSelected` (no `::ng-deep`), and
  MapLibre rewrites the element's `aria-label`, which the component restores after `addTo`.
- **The live path must never break the fallback.** All engine work is guarded; a failure
  sets `failed`, which flips `showMap` off and restores the schematic with its note.
- **One class binding per element.** Every marker/pin/content element receives one complete
  slot string; modifier slots repeat their base classes so no two colour utilities compete.
- **The dark palette comes from the media service.** The `IDecafComponent` effect
  toggles `dcf-palette-dark` on the host; the palette utilities' `dark:` pairs and the
  `:host-context(.dcf-palette-dark)` compiled mixin react to it.
- **No `ChangeDetectionStrategy` is added** (program policy); the component relies on
  signal reads in the template.
- **The MapLibre stylesheet comes with the engine.** The live map requests `maplibre.css`
  from the same asset route as the engine script (installed with it, never a CDN); a
  missing stylesheet never blocks the map or the schematic fallback.

## Spec

```bash
npm run test:fast -- --include='**/map*.spec.ts'
```

`genui-map.component.spec.ts` proves the title/canvas/list/note render, the schematic fallback without an engine (loader not called), the coordinate projection, the location/route limits clamps, the selection from state and by click on markers and list buttons, the live map with a mocked engine global (container, one pin per location, selection sync, camera moves, `engineUrl` forwarding), the failure fallback, the empty state, every theme slot through the DOM, the palette-only stylesheet with its dark mixin and theme utilities, the `IDecafComponent` surface and the dark palette reaction.
