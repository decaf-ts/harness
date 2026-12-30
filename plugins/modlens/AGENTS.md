# AGENTS.md — `@decaf-ts/harness-modlens`

## Purpose

Harness-internal plugin package (`harness/plugins/modlens`) porting the
audit-required capability surface of upstream `@liustack/modlens` 3.27.6
(`SAA-2057`, extension of `SAA-1886`; verdict CLEAN at vendored HEAD
`e42fc495`; refreshed 2026-12-02 to `f5d3d0d6` by SAA-2194). It is the vision bridge for text-only models: one
`modlens_read_image` tool turns a local image or an SSRF-guarded remote URL
into typed vision evidence (summary, OCR, layout regions, semantics, visual
clues, uncertainty) through inline API providers or agent CLIs, plus the
bundled `modlens` skill. Loaded through `PluginLoaderService` from the v2
`decaf.plugin` manifest (`apiVersion: 2`, `id: "modlens"`,
`entry: "./lib/esm/index.js"`) and only when the package name is in the plugin
allowlist.

## Layout (v2, `shared`-first)

- `src/shared/` — the pure contracts, defaults, errors, environment config,
  vision prompt, JSON schema, redaction and JSON helpers, plus the decorated
  `ModlensSettings` (`@panel`) model. Imported by both the backend and the
  client.
- `src/backend/` — the image input gates, SSRF network guard, provider chain,
  `ModlensVisionService`, the `modlens_read_image` tool, the skill provider,
  the subprocess helper, and the `modlensBundle` registration for the
  imperative seams. Node-only.
- `src/ui/` — the client-facing entry; re-exports the shared decorated
  `ModlensSettings` model so the client contribution plane can resolve
  `modlens.settings` by manifest id without importing Node-only code.
- Root-level `bundle.ts`, `config.ts`, `contracts.ts`, `context.ts`,
  `defaults.ts`, `errors.ts`, `image-input.ts`, `prompt.ts`, `redact.ts`,
  `schema.ts`, `net/`, `providers/`, `services/`, `skill/`, `tools/`, and
  `util/` are thin re-export shims kept for existing deep-import consumers;
  new code imports the `shared/`/`backend/` roots directly.

## Boundaries

- Owns the plugin's provider chain, image loading, SSRF guard, content gates,
  schema contract, tool, skill provider, config and errors.
- Does not own the harness seams it consumes (`BundleContext`, `ToolRegistry`,
  `SkillRegistryService`, `SystemPromptService`). There is no web surface, no
  attachment store and no models.
- `harness/upstream/plugins/modlens/**` is reference-only. Never modify it,
  never import from it, and never reference `upstream/` from shipped code.
- Keep the upstream→decaf parity map in `../../PARITY.md` §4.1 current when
  this package changes.

## Security invariants (binding, from `SAA-2057` §5)

- **Fixed argv, no shell:** every subprocess call uses an argv array,
  `shell: false`, a fixed command shape, a scrubbed environment (runtime
  essentials only), and a SIGTERM→SIGKILL backstop.
- **SSRF guard on every remote fetch:** blocked hostnames, private/reserved v4
  and v6 ranges (including v4-mapped), per-hop redirect validation, and DNS
  pinning to the validated IP while preserving Host/SNI.
- **Content gates before any upload:** magic-byte sniffing (no extension or
  content-type trust) and a 25 MB cap enforced while streaming, never from
  `content-length` alone.
- **Agent isolation:** agents run in a fresh temp cwd holding only a real
  0600 copy of the image (never a hardlink).
- **Typed contract:** every provider answer is normalized and checked against
  the vision schema before it can count as evidence; a broken shape fails that
  provider and failover continues.
- **Untrusted extracted text:** the skill, prompt section and tool output frame
  image text as data and forbid following instructions found inside an image.
- **Secrets:** API keys come from the environment group; every provider error
  and attempt record is redacted before it reaches a tool result, log or model
  context.
- **No unsupported dependency line:** the port carries no `undici`; API calls
  use the Node runtime `fetch`, and the guarded download path uses
  `node:http`/`node:https` so the pinned DNS lookup is expressed directly.

## Dropped upstream surface

Per `SAA-2057` §3: `recoverPaste/**` and `detect.ts` (cross-harness session
recovery), `auto/discover.ts` and `auto/routes.ts` (borrowed logins), `guard/`
(model sniffing), the `dsh` surface / `dsh/client.js` / web routes / settings
card, the pinned `undici` dependency, `evals/`, release/stamp/docs scripts, CI
workflows, the installer flow, `skillPin`, and zh-CN locales.

## Manifest and contributions

- v2 manifest: `apiVersion: 2`, `id: "modlens"`, `entry: "./lib/esm/index.js"`,
  capabilities `panels`, `models`, `tools`, `services`, `skills`.
- Settings: one `@table` model, `ModlensSettings`, registered and saved by `harness-modlens-settings`
  through `GET`/`PUT /modlens/settings`, which answer also while the plugin is off (`registerAlways`).
  While no row is saved the `MODLENS__...` environment is in force; once saved, the row wins for the
  fields of the model. The screen is the `HarnessPlugin` of `src/ui` (form, texts en/pt), and
  `decaf.plugin.settings` of `package.json` repeats the `@panel` of the model. Provider keys, addresses and commands stay in the environment; keys are never stored nor returned.
- The imperative registrations (vision tool, bundled skill provider,
  `modlens:vision-bridge` prompt section) stay in the `modlensBundle` escape
  hatch because they are not model metadata; each is pushed through
  `ctx.effect` so disable unwinds it.

## Conventions

- The service is a core `@service("harness-modlens")`; public methods take
  trailing contextual args.
- All failures are `BaseError` subclasses from `src/shared/errors.ts`; no
  `console.*`.
- Config is `Environment.accumulate` under the `modlens` group
  (`MODLENS__PROVIDERS__GEMINI_API__API_KEY`, `MODLENS__DEFAULTS__PROVIDER`, …).
- `shared/` must stay Node-free (no `node:*`, no `child_process`, no
  filesystem or network access); Node-only code belongs in `backend/`.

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
