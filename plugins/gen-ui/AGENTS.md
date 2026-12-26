# AGENTS.md — `@decaf-ts/harness-genui`

## Purpose

Harness-internal plugin package (`harness/plugins/gen-ui`) porting the
audit-required capability surface of upstream `@changfenhuang/dsh-genui` 0.17.0
(SAA-2026 verdict: **CLEAN**, audited HEAD `90c3617`; refreshed 2026-12-02 to
`28c4509b` by SAA-2194; additive component kinds `schedule`, `gantt`,
`x-post`, `linkedin-post` ported server-side in phase 10 — their browser
renderers remain a follow-up in `for-angular/gen-ui`). It teaches the model the
```decaf-ui fence language, validates and deterministically repairs specs, ships
the `genui` skill, exposes the `render_ui` and `validate_decaf_ui` model tools,
relays rendered-component actions back to the model, and serves the renderer's
lazy engine bundles. It is loaded through `PluginLoaderService` from the v2
`decaf.plugin` manifest (`apiVersion: 2`, `id: "genui"`,
`entry: "./lib/esm/index.js"`) and only when the package name is in the plugin
allowlist.

## Layout (v2, `shared`-first)

- `src/shared/` — the pure guard/parse/spec runtime (`genui/`), fence helpers,
  contracts, environment config, errors, and the `@panel`-decorated
  `GenuiSettings` model. Imported by both the backend and the client.
- `src/backend/` — prompt sections, the two model tools, the bundled skill
  provider, the action/asset/fence-feedback services, the `/genui` controller,
  and the `genuiBundle` registration for the imperative seams.
- `src/ui/` — the client side: `plugin.ts` and `shell.ts` (what the application
  loads at start, no component), `public-api.ts` (`/ui`), one folder per
  component in `components/`, the pure and state helpers in `helpers/` and the
  injectables in `services/`.
- `src/shared/engines.ts` — the fixed list of lazy rendering engines (Mermaid, Three.js,
  MapLibre with its control stylesheet), pinned by version, archive URL and SHA-512.
  `GenuiEngineService` installs one engine into `<harness home>/externals/genui` when a
  drawing first needs it (or from the local settings route), shares the single cross-process
  install and verifies the files on every serve; it exposes the `/genui/engines` routes
  (`GET /genui/engines/job` is the present install job) and the drawing-surface
  `POST /genui/assets/:engine/ensure`. The install job is the `GenuiEngine` update item `all`
  (`updates/GenuiEngineSource.ts`): each change travels as a piece of the updates entry, and the
  screen reads the job by its route. `GenuiAssetService` serves the installed files, then the
  legacy package folder. No engine ships in the package.
- Root-level `index.ts` and `bundle.ts` are the package entries; code imports the
  `shared/` and `backend/` roots directly.

## Boundaries

- Owns the GenUI guard pipeline (`src/shared/genui/`), fence JSON parse/repair
  (`src/shared/`), the two model tools, the bundled skill provider, the fence
  prompt sections, the turn-boundary repair loop, the action relay, and the
  `/genui` routes.
- Owns the server-side contract for the additive `schedule`, `gantt`, `x-post`,
  and `linkedin-post` kinds: schema/spec types, `shared/genui/schedule-data.ts`
  (time scales, axis ticks, repair, gantt-axis inference, semantic validation),
  guard repair/validate branches, and the `GENUI_LIMITS` entries. The matching
  browser renderers and the `social-text` counting/fold helper are in `src/ui/`.
- Does not own the harness seams it consumes (`BundleContext`, `EventBus`,
  `ToolRegistry`, `SystemPromptService`, `SkillRegistryService`,
  `SessionsApiService`). The renderer consumes the parses this package owns.
- `harness/upstream/plugins/**` is reference-only. Never modify it, never
  import from it, and never reference `upstream/` from shipped code.

## Security invariants (binding, from SAA-2026)

- The guard pipeline is the security core. Every allowlist stays as audited:
  component whitelist, `safeHref` (https/mailto), `safeMediaSrc`
  (http(s)/relative, control chars rejected), chart option danger regex plus
  `url(` stripping and forced `tooltip.renderMode: 'richText'`, KaTeX
  `trust:false` with caps, safe-math whitelist.
- Map specs carry no style/source/worker/credential fields; the default map is
  offline and only trusted host config may add tiles.
- Secret fields are never persisted, never enter submit/action payloads, and
  never echo in diagnostics. The prompt and skill ban requesting secrets.
- The asset route keeps the audited flat-name regex byte-for-byte, sets an
  explicit JavaScript content type, ETag revalidation, and
  `X-Content-Type-Options: nosniff` (audit A-2).
- Renderer SVG sanitization is allowlist-based (audit A-1):
  `src/ui/helpers/sanitize.ts`.
- Resource limits are the unrestricted-resource-consumption control: 200 nodes,
  depth 8, option/table/chart budgets, 2 fence corrections per repair sequence,
  and the 16 KiB action payload cap.

## Dropped surface (do not port)

dsh-go native projection, standalone artifact export, gallery/demo/site,
achievements, installers, and the upstream e2e/acceptance scripts. Keep the
parity map in `../../PARITY.md` current when this changes.

## Conventions

- Every service is a core `@service("harness-genui-…")` class extending
  `Service`; every public method takes trailing contextual args and resolves
  `logCtx(...)`. No `console.*`.
- All failures are `BaseError` subclasses from `src/shared/errors.ts`.
- Settings: one `@table` model, `GenuiSettings`, registered and saved by `harness-genui-settings`
  through `GET`/`PUT /genui/settings`, which answer also while the plugin is off (`registerAlways`).
  While no row is saved the `GENUI__...` environment is in force; once saved, the row wins for the
  fields of the model. The screen is the `HarnessPlugin` of `src/ui` (form, texts en/pt), and
  `decaf.plugin.settings` of `package.json` repeats the `@panel` of the model. `surface` needs a restart, or the plugin off and on.
- The `genuiBundle` escape hatch keeps the
  non-metadata registrations (prompts, tools, skill provider, services,
  turn-stopping hook, controller) reversible through `ctx.effect`.
- Config is `Environment.accumulate` under the `genui` group.
- Pure guard/parse helpers stay framework-free and synchronous so both the
  server and the renderer can use the same output.

## Testing

Test files never live under this package. The harness test tree is
`tests/unit` / `tests/integration` with `.test.ts` suffixes per
`common/enforce-test-layout`.

## Panel/slot model and SDK location

- A panel targets a host slot through `PanelContribution.slot`; there is no
  `@slot` decorator. The validated panel→slot and slot-control model (add /
  replace / remove / order / width / weight, contribution keys, precedence and
  known gaps) is `PARITY.md` §4.3 and `src/backend/plugins/AGENTS.md` "Panels, slots,
  and cross-plugin extension".
- Authoring helpers live in the workspace SDK at `harness/harness-plugin-sdk`
  (`@decaf-ts/harness-plugin-sdk`); this package's v2 manifest entry now points
  at the `build-scripts` ESM output (`./lib/esm/index.js`).
