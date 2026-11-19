# AGENTS.md — `@decaf-ts/harness-modlens`

## Purpose

Harness-internal plugin package (`harness/plugins/modlens`) porting the
audit-required capability surface of upstream `@liustack/modlens` 3.27.5
(`SAA-2057`, extension of `SAA-1886`; verdict CLEAN at vendored HEAD
`e42fc495`). It is the vision bridge for text-only models: one
`modlens_read_image` tool turns a local image or an SSRF-guarded remote URL
into typed vision evidence (summary, OCR, layout regions, semantics, visual
clues, uncertainty) through inline API providers or agent CLIs, plus the
bundled `modlens` skill. Loaded through `PluginLoaderService` from the
`decaf.harness.plugin` manifest and only when the package name is in the plugin
allowlist.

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

## Conventions

- The service is a core `@service("harness-modlens")`; public methods take
  trailing contextual args.
- All failures are `BaseError` subclasses from `src/errors.ts`; no `console.*`.
- Config is `Environment.accumulate` under the `modlens` group
  (`MODLENS__PROVIDERS__GEMINI_API__API_KEY`, `MODLENS__DEFAULTS__PROVIDER`, …).

## Testing

Test files never live under this package. The harness test tree is
`tests/unit` / `tests/integration` with `.test.ts` suffixes per
`common/enforce-test-layout`.
