# AGENTS.md — `@decaf-ts/harness-genui`

## Purpose

Harness-internal plugin package (`harness/plugins/gen-ui`) porting the
audit-required capability surface of upstream `@changfenhuang/dsh-genui` 0.16.0
(SAA-2026 verdict: **CLEAN**, audited HEAD `90c3617`). It teaches the model the
```dsh-ui fence language, validates and deterministically repairs specs, ships
the `genui` skill, exposes the `render_ui` and `validate_dsh_ui` model tools,
relays rendered-component actions back to the model, and serves the renderer's
lazy engine bundles. It is loaded through `PluginLoaderService` from the
`decaf.harness.plugin` manifest and only when the package name is in the plugin
allowlist.

## Boundaries

- Owns the GenUI guard pipeline (`src/genui/`), fence JSON parse/repair
  (`src/shared/`), the two model tools, the bundled skill provider, the fence
  prompt sections, the turn-boundary repair loop, the action relay, and the
  `/genui` routes.
- Does not own the harness seams it consumes (`BundleContext`, `EventBus`,
  `ToolRegistry`, `SystemPromptService`, `SkillRegistryService`,
  `SessionsApiService`). The Angular renderer lives in `for-angular/src/gen-ui`
  (`@decaf-ts/for-angular/gen-ui`) and consumes the parses this package owns.
- `harness/upstream/plugins/**` is reference-only. Never modify it, never
  import from it, and never reference `upstream/` from shipped code.

## Security invariants (binding, from SAA-2026)

- The guard pipeline is the security core. Every allowlist stays as audited:
  component whitelist, `safeHref` (https/mailto), `safeMediaSrc`
  (http(s)/relative, control chars rejected), ECharts danger regex plus
  `url(` stripping and forced `tooltip.renderMode: 'richText'`, KaTeX
  `trust:false` with caps, safe-math whitelist.
- Map specs carry no style/source/worker/credential fields; the default map is
  offline and only trusted host config may add tiles.
- Secret fields are never persisted, never enter submit/action payloads, and
  never echo in diagnostics. The prompt and skill ban requesting secrets.
- The asset route keeps the audited flat-name regex byte-for-byte, sets an
  explicit JavaScript content type, ETag revalidation, and
  `X-Content-Type-Options: nosniff` (audit A-2).
- Renderer SVG sanitization must be allowlist-based (audit A-1) — that work
  belongs with the `for-angular` renderer, not this package.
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
- All failures are `BaseError` subclasses from `src/errors.ts`.
- Config is `Environment.accumulate` under the `genui` group.
- Pure guard/parse helpers stay framework-free and synchronous so both the
  server and the renderer can use the same output.

## Testing

Test files never live under this package. The harness test tree is
`tests/unit` / `tests/integration` with `.test.ts` suffixes per
`common/enforce-test-layout`.
