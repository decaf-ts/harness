# AGENTS.md — `@decaf-ts/harness`

Client-server AI harness built on decaf-ts: a `for-nest` backend, a
`for-angular` frontend, and a framework-free core runtime shared by both.
Modeled functionally on the DeepSeek harness, implemented with decaf services,
decorated models, and injectable registries. The vendored `upstream/deepseek`
tree is a reference-only snapshot that is never modified and may be deleted by
the user after delivery (see Upstream reference): no runtime, build, or source
dependency may point at it.

## Binding decisions

1. Client-server: `for-nest` backend + `for-angular` frontend. Electron is a
   later carrier; nothing in the architecture blocks it.
2. LLM seam is a `ClientBasedService` (`BaseLlmService`), not a decaf adapter.
   `DeepSeekLlmService` and `MockLlmService` are product providers selected by
   `env.harness.llm.provider`.
3. Persistence: `SessionEvent` log through decaf `ModelService`; fs adapter by
   default, RAM for unit tests, CouchDB switchable by config.
4. Plugins are npm packages with a `decaf.harness.plugin` manifest, loaded by
   `PluginLoaderService` on top of `integrations-loader`; profile/bundle/patch
   layering is preserved.
5. Default UI targets the DeepSeek `dsh web` surface: session sidebar,
   conversation/chat, composer, tool/reasoning rendering, settings drawer.
6. Config uses `Environment.accumulate` nested `__` groups; immutable at runtime.
7. New generic chat/layout components live in the `for-angular` agent area and
   are consumed as published components.
8. Every harness service uses core `@service(...)`; `@injectable`/`@inject` are
   reserved for non-service values. Every public/protected service method takes
   trailing contextual args and resolves `{ log, ctx }` via `logCtx(...)`.
9. Primary keys are `@pk()` alone. `@column()` only where validation or
   persistence semantics are stacked; otherwise use `@prop()`. The fs-adapter
   round-trip test is the arbiter.
10. No dependency on `upstream/deepseek`; theme and assets are copied in.
11. `AGENTS.md` files record the current architecture only — no changelog.
12. The client transport implements for-angular `AgentChatTransport` and keeps
    the UI message/stream vocabulary AI-SDK-compatible; SSE frames stay internal.
13. Everything is tested through `@decaf-ts/utils/tests` reporting helpers; real
    adapters are preferred over mocks.
14. `upstream/deepseek` is a vendored, reference-only snapshot: never modified
    by any agent, build, or tooling. `PARITY.md` records the upstream→decaf
    transformation map and is kept updated on every harness change (see
    Upstream reference).

## Upstream reference

`harness/upstream/deepseek` is the vendored copy of the upstream DeepSeek
harness — the parity reference this port was built from. It is reference-only:
no agent, build step, or tooling may change anything under `upstream/`, the
harness must run with upstream absent, and the user deletes it after delivery
at their discretion.

- [PARITY.md](PARITY.md) records the exact upstream→decaf transformation map:
  every ported upstream module/package and its decaf replacement, what was
  dropped, and what was added and why.
- **Maintenance rule:** `PARITY.md` must be kept updated on every change to
  the decaf harness. When the upstream deepseek version is updated, the parity
  doc is what lets an LLM quickly and cheaply identify exactly what/where must
  change to maintain parity.
- Upstream stays at its own pinned git checkout: `git -C upstream/deepseek
  status --porcelain` must return empty (zero modifications), and no file
  under `src/` may reference `upstream/deepseek` (grep acceptance check).

## Skills setup (creator plugin packages)

The harness core bundles no creator skills and has **no `@decaf-ts/with-ai`
dependency edge**. Creator skills ship as optional plugin packages, discovered
and enabled through the same plugin loader as every other capability:

- **`@decaf-ts/harness-creator`** (lean, unpublished/private): the five
  first-party creator skills and the creator theme. It has no `with-ai` edge.
- **`@decaf-ts/harness-creator-full`** (`private`): the same five skills plus a
  materialized snapshot of the decaf-ts reference skills under `skills/decaf`.
  This is the only package with a `@decaf-ts/with-ai` provenance edge, and it is
  a `devDependency` used to materialize the snapshot, never a harness-core edge.

  | Skill | Use |
  |:--|:--|
  | `harness-ui-contrib` | `@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@uion` metadata, slot vocabulary, contribution templates |
  | `harness-provider` | `@llmProvider` recipe, models/settings, key sourcing |
  | `harness-theme` | scoped plugin stylesheets and token rules |
  | `harness-plugin-publish` | scaffold, build, test, install, enable, update, publish |
  | `creator-mode` | the composite request -> metadata -> install -> enable -> verify loop with per-step token budgets |

- **Build:** `npm run build:plugins` builds the six capability plugins, then
  `@decaf-ts/harness-creator` and `@decaf-ts/harness-creator-full`, each into
  its package `dist/`.
- **Enable:** add the package name to `plugins.enabled` (`PLUGINS__ENABLED__N`)
  with the plugin package discoverable under a configured `plugins.roots`,
  `process.cwd()/node_modules`, or `~/.decaf-harness/plugins`. The creator
  bundle registers its `SKILL.md` roots as `BundledSkillProvider`s at rank 50
  (creator) and 60 (decaf subset) through `ctx.skills.registerProvider`.
- **Degradation:** creator absent -> no creator skills and no boot error;
  creator enabled -> exactly the five creator skills; creator-full present but
  its `skills/decaf` snapshot missing -> lean five-skill fallback with a
  warning, never a boot failure.
- **No core artifacts:** there is no `harness/skills` tree, no
  `npm run harness:skills` script, and no `tools/vendor`/`tools/skills` copy in
  the harness. The vendored with-ai npm-package tarball (an ordinary gzipped
  package whose private `dist/content/**` payload is `.enc`-encrypted, not an
  encrypted archive) and its installer live entirely inside
  `plugins/creator-full/tools/`. The legacy installer is package-local: it
  reads `plugins/creator-full/tools/decaf-ts-with-ai-2.11.0.tgz`, extracts
  under `plugins/creator-full/tools/.vendor`, installs into
  `plugins/creator-full/skills`, and reads the password from
  `plugins/creator-full/.with-ai`.
- **Private skills materialization:** run
  `npm --workspace @decaf-ts/harness-creator-full run materialize` while
  preparing that package; it uses the private `@decaf-ts/with-ai` devDependency
  and writes only under `plugins/creator-full/skills/decaf`.

## Module map

```
src/
  core/        framework-free runtime shared by server and client
    events/    EventBus (five dispatch modes), live observables
    registry/  HarnessRegistry capability locator
    session/   Session/SessionEvent models, append-only SessionLogService
    llm/       BaseLlmService, DeepSeek, Mock, provider selection
    tools/     tool contract, registry, guarded pipeline, built-ins
    prompt/    system prompt and tool-schema assembly
    agent/     Agent model + turn/step loop
    skills/    skill registry and filesystem provider
    errors.ts  harness BaseError hierarchy
  plugins/     plugin manifest types (v2), loader v2 entry scan, built-in bundles, contribution catalog
  server/      for-nest module, controllers, SSE bridge, env, bootstrap
  client/      for-angular app shell, transport, theme tokens
plugins/       harness-internal plugin packages (npm workspaces, allowlist-gated)
  terminal/    dsh-tui capability port: user questions, approvals, web surface
  workflow/    dsh-pstack capability port: skills, models, roles, subagents, presets, readonly, poteto
  files/       dsh-at-file capability port: bounded workspace path search and @path references (no file content)
  gen-ui/      dsh-genui capability port: dsh-ui fence, guard pipeline, render_ui/validate tools, action loop, skill
  memory/      dsh-mnemon capability port: layered working/project/cross-session memory, provider registry, View/Route/Action receipts, prompt assembly, memory-backed skills
  modlens/     @liustack/modlens capability port: modlens_read_image vision bridge, provider failover, SSRF-guarded remote images, agent-CLI isolation, skill
tests/unit/    unit suites (non-UI layout: tests/unit, tests/integration)
workdocs/      evidence, reports, screenshot comparisons (not published)
```

## Conventions

- Persistence calls go through the decaf `ModelService`/`Repository` stack; no
  direct adapter access outside the persistence owner.
- All failures are `BaseError` subclasses from `src/core/errors.ts`; never throw
  raw `Error` and never `console.*`.
- Durable session events are append-only: the log never updates or deletes an
  event row. Live notifications ride the EventBus; the server republishes
  `session/*` and `agent/*` over SSE.
- Test tree is `tests/unit` / `tests/integration` with `.test.ts` suffixes.

## Commands

- `npm run build` / `npm run build:prod`
- `npm run build:plugins` — builds the `plugins/*` npm-workspace packages
  (`@decaf-ts/harness-terminal`, `@decaf-ts/harness-workflow`,
  `@decaf-ts/harness-files`, `@decaf-ts/harness-genui`,
  `@decaf-ts/harness-memory`, `@decaf-ts/harness-modlens`); required
  before booting with a plugin allowlisted
- `npm run test:unit` / `npm run test:integration`
- `npm run parity:transcript` / `npm run parity:contract` / `npm run parity:ui`
  / `npm run parity:all` — per-plugin parity + demo gates (SAA-2210 phase 8);
  `PARITY.md` §4.2 documents the evidence layout, negative proof and CI wiring
- `npm run lint`
- `npx tsc -p tsconfig.json --noEmit` typechecks the library/server program;
  the separately built Angular client is excluded there and is typechecked with
  `cd src/client && npx tsc -p tsconfig.app.json --noEmit`.
