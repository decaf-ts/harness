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

## Skills setup (with-ai)

Decaf-ts reference skills come from a pinned `@decaf-ts/with-ai` artifact, not a
mutable global install. The first-party creator skills are real tracked
directories under `skills/`; the vendored links are generated and git-ignored.

- **Creator skills (tracked, first-party):**

  | Skill | Use |
  |:--|:--|
  | `harness-ui-contrib` | `@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@uion` metadata, slot vocabulary, contribution templates |
  | `harness-provider` | `@llmProvider` recipe, models/settings, key sourcing |
  | `harness-theme` | scoped plugin stylesheets and token rules |
  | `harness-plugin-publish` | scaffold, build, test, install, enable, update, publish |
  | `creator-mode` | the composite request -> metadata -> install -> enable -> verify loop with per-step token budgets |

  These are served by the base bundle's `BundledSkillProvider`
  (`harness-bundled`, rank 50, read-only) from `skills/`, alongside the
  vendored `with-ai` links. The base provider scans top-level real directories
  only; it follows none of the generated symlinks.
- **Command:** `npm run harness:skills` (from `harness/`). It is idempotent and
  safe to re-run.
- **Vendored artifact:** `tools/vendor/decaf-ts-with-ai-2.11.0.tgz`
  (SHA-256 `3229c0d9d387aa37ceebff7a0f3cb7645294b2b879524fa094adbe3498181b45`).
  The script extracts it to the git-ignored `tools/vendor/with-ai`, resolves
  every `@decaf-ts/*` import from `harness/node_modules` (no extra dependency
  install), decrypts the packaged `dist/content` into
  `tools/vendor/with-ai/.decrypted/content`, and symlinks each skill into
  `harness/skills`. Only the five creator skill directories above are tracked;
  every generated link is git-ignored.
- **Password source:** `harness/.with-ai` (git-ignored, never committed), or
  `ENCRYPTION_KEY` / `CRYPTO__ENCRYPTION_KEY` in the environment. The script
  passes the value to the installer and never logs it.
- **Dedupe shim:** `tools/skills/registration-shim.cjs` preloads
  `Metadata.allowReregistration(true)` (equivalently
  `Metadata._allowReRegistration = true`). A standalone
  `decaf-with-ai install-skills` can load two `@decaf-ts/core` copies (a nested
  copy under `@decaf-ts/crypto`) and throw
  `Library already @decaf-ts/core registered...`; the shim removes that
  duplicate-registration failure. `install-skills.cjs` preloads it first; to
  drive the raw CLI instead:
  `node --require tools/skills/registration-shim.cjs tools/vendor/with-ai/lib/cjs/bin/cli.cjs install-skills --harness opencode --target skills --package-dir tools/vendor/with-ai`.
- **Recovery:** restore a missing tarball with
  `git checkout -- tools/vendor/decaf-ts-with-ai-2.11.0.tgz`. Obtain a missing
  `.with-ai` out of band from whoever provisions the harness; never commit it.
  Delete `tools/vendor/with-ai` to force a clean re-extract. Re-run the command.
- **Scope:** this tooling never imports or mutates `src/**`; it only populates
  `skills/`.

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
