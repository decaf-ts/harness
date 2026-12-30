# `@decaf-ts/harness-genui/ui`

The components are in `components/<name>/`, the pure and state helpers in `helpers/` and the
injectables in `services/`.

Browser renderer for the decaf harness GenUI plugin. It renders the repaired
`GenuiSpec` produced by `@decaf-ts/harness-genui` from a ```decaf-ui fence or a
`render_ui` tool result, and relays interactions back to `POST /genui/actions`.

## Quick start

```ts
import { provideGenui } from "@decaf-ts/harness-genui/ui/shell";

bootstrapApplication(AppComponent, {
  providers: [provideGenui({ actionUrl: "/genui/actions" })],
});
```

```html
<ngx-decaf-harness-gen-ui-fence
  [text]="messageText"
  [context]="{ sessionId, blockId: 'reply-1', specId: 'spec-1' }"
  (action)="onGenuiAction($event)"
/>
```

The chat plugin uses `ngx-decaf-harness-gen-ui-fence` for text parts and
`ngx-decaf-harness-gen-ui-block` for `meta.presentationMeta` on `render_ui` tool rows.
`ngx-decaf-harness-gen-ui-fence` is rendered by `DcfHarnessGenUiFenceComponent` (`plugins/gen-ui/src/ui/components/fence/`), which
splits the message and re-emits each inline block's outputs; every block node is rendered by
`DcfHarnessGenUiNodeComponent` (`plugins/gen-ui/src/ui/components/node/`), the switch over the whole node vocabulary.
`DcfHarnessGenUiFenceComponent` derives one render context per GenUI fence segment through the exported
`genuiSegmentContext` helper (`render-context.ts`): a single-fence part keeps its base
`blockId`/`specId`, while a multi-fence part suffixes `specId` with the segment index so each
block persists and relays its own identity.

The block renderer is `DcfHarnessGenUiBlockComponent` (`plugins/gen-ui/src/ui/components/block/`); it owns the block interaction state and always closes with the action-provenance line rendered by `DcfHarnessGenUiActionProvenanceComponent` (`plugins/gen-ui/src/ui/components/action-provenance/`).

A `panel: true` fence publishes its spec to `GenuiPanelService` instead of rendering inline. The session panel is docked by `DcfHarnessGenUiPanelDockComponent` (`components/panel-dock/`), which reads the published spec for its `context.sessionId`, renders it through the block renderer inside a header/badge/body shell, falls back to a localized empty state, and clears the session panel when its close button emits `closed`.

The `file-tree` kind is rendered by `DcfHarnessGenUiFileTreeComponent` (`components/file-tree/`), exported from the
entry point: folders that open and close with local state, with the look of the tree of the Files tab.

The `chart` kind stays in the node renderer, over the Apex charts of the library: `data` for one series or a donut,
`series` for grouped bars, stacked bars (`stacked`) or several lines, `horizontal` for bars.

The `popover` kind is rendered by `DcfHarnessGenUiPopoverComponent` (`components/popover/`): a panel in the top layer, by
click or by hover and keyboard focus, on any of the twelve placements and flipped at the edge of the viewport.

The `icon` kind is rendered by `DcfHarnessGenUiIconComponent` (`components/icon/`): 64 icons come with the entry point, the
whole set of 749 loads on first use, and an unknown name draws a dot. The names are in `skills/genui/ICON-NAMES.md`.

## Additive renderers (schedule, gantt, x-post, linkedin-post)

Four additive kinds complete the renderer vocabulary. They render inline with
no external engine, respect the same `GENUI_LIMITS` resource caps as every
other node, and route author avatars and attached images through the shared
`safeMediaSrc` sanitizer.

- `schedule` — a week board (`view: "week"`, the default, one
  column per row) or a timeline (`view: "timeline"`, every row a lane), both laid
  out on one shared clock axis (`start`/`end`, `HH:mm`, `24:00` allowed only
  as an end bound). Rows are single events or `{ group, items }` groups. Each
  event carries `label`, optional `hint`, a `tone`
  (`accent`/`success`/`warning`/`danger`/`muted`) or a literal `color` (the
  literal colour wins; it must match the gen-ui colour allowlist — `#hex`,
  `rgb()`/`rgba()`, `hsl()`/`hsla()`, or `var(--dcf-…)` — and an invalid
  value falls back to the default `tone`), and an optional `action` that
  fires the GenUI action; an event without one toggles a detail popover
  instead.
- `gantt` — the schedule event model plus `progress` (0–100, rounded to one
  decimal) and `milestone` markers (the end defaults to the start). The axis
  scale is detected per value — clock (`HH:mm`), date (`YYYY-MM-DD`), or
  datetime (`YYYY-MM-DD HH:mm`) — and is never mixed inside one axis. Tick
  generation is capped at 32 ticks (`MAX_AXIS_TICKS`); a span the
  coarsest ladder step cannot keep under that cap degrades to a two-tick
  start/end axis. The
  root `axis` is optional (inferred from the rows, falling back to
  `00:00–24:00`); groups may carry their own `axis` and `now`/`nowLabel`,
  and a group `now` requires a group axis.
- `x-post` — an X/Twitter post or thread: `author` plus `posts`, each with
  `text`, optional `images`, optional `quote`. Counting uses the official
  `twitter-text` v3 parser (URL = 23, emoji/CJK = 2, other characters = 1);
  every post shows its own counter ring with an `ok`/`near`/`over`/`invalid`
  state, and `limit` overrides the weighted budget for Premium long posts,
  clamped to 1–25 000.
- `linkedin-post` — a LinkedIn feed preview: `author`, `text`, optional
  `images`, and a `desktop`/`mobile` device toggle. The "…see more" fold is
  an estimate (≈210 characters desktop / ≈140 mobile, both also capped at
  3 rendered lines); the body is counted in code points against the
  3 000-character limit.

The `schedule` kind is rendered by `DcfHarnessGenUiScheduleComponent` (`components/schedule/`) and the `gantt`
kind by `DcfHarnessGenUiGanttComponent` (`components/gantt/`, on the library Gantt, read-only; `color`, else `tone`,
paints a bar, `now`/`nowLabel` are text lines under the charts, and an `axis` only counts, with the tasks, for the
scale of its chart; a group in another time format has its own chart). Both are exported from the entry point.

The `x-post` and `linkedin-post` kinds are rendered by `DcfHarnessGenUiSocialPostComponent`
(`components/social-post/`), exported from the entry point with `@Dynamic()`,
the `IDecafComponent` surface, its folder `theme.ts` and its own story set under
`src/stories/gen-ui/`.

The pure helpers behind these renderers are exported from the entry point:

- `schedule-data` — time parsing, axis and duration formatting
  (`detectTimeScale`, `scheduleMinutes`, `parseTimeValue`, `formatTimeTick`,
  `formatShortTimestamp`, `formatCompactEventRange`, `rangeBounds`,
  `ganttDurationMinutes`, `formatCompactDuration`, `generateAxisTicks`,
  `inferGanttAxis`), plus `repairSchedule` (coerces an unknown payload into a
  repaired `GenuiSchedule`/`GenuiGantt`, clamped to `GENUI_LIMITS`, or `null`
  for unrepairable payloads) and `validateSchedule` (collects time-semantics
  validation errors, mirroring the rules the harness guard enforces) for spec
  pipelines.
- `social-text` — X counting through the official `twitter-text` package
  (`xCharStatus`, `countXChars`, `findXUrls`, `xDisplayUrl`, `normalizeXText`,
  `X_POST_LIMIT`, `X_URL_WEIGHT`) and the LinkedIn fold (`linkedInFold`,
  `countLinkedInChars`, `LINKEDIN_FOLD`).

`GENUI_LIMITS` caps for these kinds: `maxScheduleRows` and
`maxScheduleItemsPerGroup` 60, `maxXThreadPosts` 25, `maxSocialImages` 4,
`maxXPostText` 10 000, `maxLinkedInText` 6 000. Both schedule caps are
enforced again at render time — the components slice rows to
`maxScheduleRows` and group items to `maxScheduleItemsPerGroup` — so an
oversized payload is clamped, never rejected.

**Dependency note:** `twitter-text@3.1.0 (X weighted counting and URL
extraction) is a bundled runtime dependency of `@decaf-ts/for-angular`, listed
in `src/ng-package.json` `allowedNonPeerDependencies`— it is not a peer dependency
and needs no extra install by the host;`@types/twitter-text` is dev-only.

## Theming and dark palette

A consumer therefore gets dark renderers with no extra `styles` entry: it only needs the library's global theme (`assets/theme/variables.scss`, for the `--dcf-color-gray-*` / `--dcf-color-secondary` tokens) and the `dcf-palette-dark` class on an ancestor (NgxMediaService sets it on `<html>`).

GenUI table cells share `TABLE_CELL_BASE`, which carries the `hover:bg-gray-50 dark:hover:bg-white/5` row-hover pair in both palettes; the body `<tr>` carries the same pair so the row element paints the hover background as well.

## Freeform `visual` renderer (P1-1 / D1)

A `visual` node carries a self-contained HTML fragment (`html`, optional
`title`) that may run local interaction. It is the only node that renders
model-authored markup, and it does so **only** inside an isolated browsing
context: `DcfHarnessGenUiVisualComponent` composes the fragment into a nested
`srcdoc` document (`buildVisualDocument`) and mounts it through an iframe with
`sandbox="allow-scripts"` — no `allow-same-origin`, `allow-forms`, or
`allow-popups`. The fragment never touches the host DOM and cannot read host
state.

- **CSP:** `default-src 'none'` with inline script/style only, `img`/`font`/
  `media` restricted to `data:`, `connect-src 'none'`, and `object-src`,
  `base-uri`, `form-action` (`navigate-to` where supported) all `'none'`.
- **Bridge:** the outer relay forwards only `ready`, `height`, and `error` from
  the child to the host and only `theme` from the host to the child. Each
  direction checks `event.source`; the host additionally requires the opaque
  `"null"` origin before trusting a report.
- **Theme/height/error:** the host forwards a bounded set of computed theme
  tokens (and re-sends them on host theme changes), clamps the child-reported
  height to `MAX_VISUAL_FRAME_HEIGHT`, and surfaces child errors in a
  `role="alert"` line.
- **Bounds:** input over `GENUI_LIMITS.maxCode` (12 000 chars) or blank is
  rejected with a localized message and is never executed.
- **Disabled plugin:** the renderer is inert unless a spec produced by the
  enabled gen-ui plugin supplies a `visual` node; disabling the plugin removes
  the fence/action surface entirely.

The bridge constants and pure helpers (`GENUI_VISUAL_BRIDGE`,
`buildVisualDocument`, `readVisualTheme`) are exported from the entry point for
tests. Security review of this boundary is a merge gate.

## Security boundaries (SAA-2026)

- SVG sinks use the allowlist sanitizer in `sanitize.ts` (A-1), never a regex
  blocklist; the `svg` kind is rendered by `DcfHarnessGenUiSvgComponent`
  (`components/svg/`), whose `DomSanitizer` bypass runs only on the
  non-empty allowlist output and never on rejected markup. Mermaid keeps
  `securityLevel: "strict"`, the diagram-kind allowlist, and
  `suppressErrorRendering`.
- `safeHref` allows `https`/`mailto`; `safeMediaSrc` allows `http(s)` and
  relative URLs and rejects control characters.
- Secret (`inputType: "password"`) fields never persist, never join submit or
  action payloads, and never appear in provenance.
- Map specs render offline from coordinates only; no style, source, worker, or
  credential field is read.
- Resource limits come from `GENUI_LIMITS`.

## Heavy engines

`mermaid`, `three`, and `maplibre` are not bundled here or in the plugin package. The
first time a drawing needs one engine, `GenuiAssetLoaderService` reads
`GET /genui/assets/:file?rev=…`; when absent it asks `POST /genui/assets/:engine/ensure`
and retries after that single engine is downloaded (pinned by SHA-512, fixed list) under
the harness home; MapLibre's control stylesheet (`maplibre.css`) travels with it. An engine
already served by an installed copy, the legacy package folder or the Files `mermaid` extra
needs no download. While it comes the drawing shows its preparing text; offline it keeps
its existing fallback and offers Try again. `diagram`, `plot`, `svg`, and `chart`
render inline and need no engine. The map renderer is offline-only by default.

The `diagram` kind is rendered by `DcfHarnessGenUiDiagramComponent`
(`components/diagram/`), exported from the entry point with `@Dynamic()`,
the `IDecafComponent` surface, its folder `theme.ts` and its own story set under
`src/stories/gen-ui/`; `DcfHarnessGenUiNodeComponent` imports it directly and `GenuiModule`
does not list it.

The `echart` kind is drawn by `DcfHarnessGenUiChartComponent` of the genui plugin
(`plugins/gen-ui/src/ui/components/chart/`), with the Apex charts of the library. The `map` kind is rendered by `DcfHarnessGenUiMapComponent`
(`components/map/`), also exported with `@Dynamic()`, the `IDecafComponent`
surface and its folder `theme.ts`; it stays offline-only, projecting coordinates into
a fixed SVG view box.

The `mermaid` kind is rendered by `DcfHarnessGenUiMermaidComponent` (`components/mermaid/`),
exported from the entry point with `@Dynamic()`, the `IDecafComponent` surface, its folder
`theme.ts` and its own story set under `src/stories/gen-ui/`. It loads the `mermaid` engine
lazily and keeps `securityLevel: "strict"`, the diagram-kind allowlist and the trusted-`<svg`
root check. The `plot` kind is rendered by `DcfHarnessGenUiPlotComponent` (`components/plot/`),
also exported with `@Dynamic()`, the `IDecafComponent` surface and its folder `theme.ts`; it
samples expressions offline with no engine and paints its series through the palette token
chain.

The `scene3d` kind is rendered by `DcfHarnessGenUiScene3dComponent` (`components/scene3d/`),
exported from the entry point with `@Dynamic()`, the `IDecafComponent` surface, its folder
`theme.ts` and its own story set under `src/stories/gen-ui/`. It loads the `three` engine
lazily, caps meshes at `GENUI_LIMITS.maxMeshes`, renders one frame and disposes the renderer on
destroy; failures render a localized `scene3d.failed` message. The `svg` kind is rendered by
`DcfHarnessGenUiSvgComponent` (`components/svg/`), also exported with `@Dynamic()`, the
`IDecafComponent` surface and its folder `theme.ts`; it renders inline with no engine through
the `sanitizeSvg` allowlist.

## i18n

Renderer chrome ships English and Portuguese dictionaries in
`i18n/genui-i18n.ts`. Model-facing protocol text is not translated.
