# decaf-ts release order for the `@decaf-ts/harness` delivery (corrected)

- **Issue:** SAA-2308, parent SAA-1741. Supersedes the verdict in the SAA-2301 version of this document.
- **Pinned revisions:** harness `cf7e064e2352d5708710299d25411dcaa116e2ea` (master, clean at the time of
  analysis); umbrella submodules read at their committed `HEAD` (`for-angular` `471c3796`, `ui-decorators`
  `a950e07`, `integrations` `a5d8f9e`, everything else as listed in §1).
- **Scope:** the `@decaf-ts/*` publish set and dependency-correct order for the harness delivery, plus the
  plugin-code provenance answer. **Nothing was published, pushed, branched, or opened as a PR.** The only
  repository change is this document and the harness manifest pins in §5.
- **Current posture (authoritative):** **§12 (SAA-2931, 2026-12-06) is the authoritative
  board-manual ordered release list** (integration `1.1.0`, harness plugin SDK `0.3.0`,
  harness creator `0.2.0`, harness `0.1.0` last), plus the decoration/logging `1.0.0`
  dependency-update propagation triggered by the board's dependency update. §12 supersedes
  §10/§11 for the ordered publish list. `@decaf-ts/integrations` `1.0.0 -> 1.1.0`
  (**minor**, not major), `@decaf-ts/harness-plugin-sdk` `0.3.0`,
  `@decaf-ts/harness-creator` `0.2.0` (merged; `@decaf-ts/harness-creator-full` removed).
  §1–§9 are historical revisions; their `0.16.6`/`0.17.0`/`0.18.0`/SDK `0.2.0` targets are superseded.

## TL;DR — the previous "nothing needs releasing" verdict was wrong

The harness dependency closure is **21 library packages**. Three of them are **ahead of the published
version and are required by the harness**, so the corrected publish set is five packages and the harness is
still last:

| Order | Package | Published now | Local committed HEAD | Target | Bump | Why it is in the set |
| ----: | ------- | ------------- | -------------------- | ------ | ---- | -------------------- |
| 1 | `@decaf-ts/ui-decorators` | `0.24.0` | `v0.24.0-2-ga950e07` | **`0.25.0`** | minor | New public `./plugin` export subpath (plugin API/decorators/slots). Absent from `0.24.0`. |
| 2 | `@decaf-ts/integrations` | `0.16.6` | `v0.16.6-2-ga5d8f9e` | **`0.17.0`** | minor | New public backend-plugin contract exports in `./plugins`. Absent from `0.16.6`. |
| 3 | `@decaf-ts/for-angular` | `0.15.4` | `v0.15.4-4-g471c3796` | **`0.15.5`** | patch | Additive `gen-ui` renderers (`schedule`/`gantt`/`social-post`) the harness gen-ui feature emits. Absent from `0.15.4`; also removes the `file:` pin blocker. |
| 4 | `@decaf-ts/harness-plugin-sdk` | unpublished (404) | `0.1.0` workspace | **`0.1.0`** | first publish | Public authoring SDK; re-exports both new API subpaths. Not part of the harness tarball. |
| 5 | `@decaf-ts/harness` | unpublished (404) | `0.1.0` | **`0.1.0`** | first publish | Delivery target; always last. |

No other module in the 21-package closure falls into the "ahead-of-publish **and** required" class. In
particular `logging`, `as-zod`, `crypto` are ahead of their tags but only by CI/README/dependency-metadata
commits that the harness does not consume; `core`, `as-graph`, `for-nest`, etc. are exactly at their
published tag.

Bump justification: `ui-decorators` and `integrations` add **new public API surface** (a new entrypoint and
new exported contracts), which is a minor change under SemVer; every existing export is preserved. The
`for-angular` change is purely additive inside the existing `./gen-ui` entrypoint (new renderer components,
no existing export removed or changed), so it is a patch on the `0.15.x` line, matching that repo's
`v0.15.1`–`v0.15.4` cadence. (If the team prefers strict pre-1.0 "feature = minor" for `for-angular` too, the
only change is `0.15.5` → `0.16.0` and the range `^0.15.5` → `^0.16.0`; the chosen release target is
`0.15.5`.)

## 1. Closure classification — every module in the harness dependency closure

Method (read-only, reproducible): for each package directory, `git describe --tags` and
`git log --oneline <tag>..HEAD`; `npm view @decaf-ts/<pkg> dist-tags.latest`; download the published
tarball and inspect its `exports` and built symbols; grep the harness for the import specifiers/symbols.

Ownership categories: **(a)** unchanged / already satisfied; **(b)** ahead of publish but not consumed by the
harness; **(c)** ahead of publish **and** required by the harness.

| # | Package | Harness pin | npm latest | Local committed HEAD | Ahead of publish | Class |
| -: | ------- | ----------- | ---------- | -------------------- | ---------------- | ----- |
| 1 | `@decaf-ts/logging` | `0.30.3` | `0.30.3` | `v0.30.3-2-gdb07a6a` | 2 — CI/README only | (b) |
| 2 | `@decaf-ts/utils` | `2.3.0` (dev) | `2.3.0` | `v2.3.0` | none | (a) |
| 3 | `@decaf-ts/for-testing` | `1.4.0` (dev) | `1.4.0` | `v1.4.0` | none | (a) |
| 4 | `@decaf-ts/decoration` | `0.20.2` | `0.20.2` | `v0.20.2` | none | (a) |
| 5 | `@decaf-ts/decorator-validation` | `1.26.0` | `1.26.0` | `v1.26.0` | none | (a) |
| 6 | `@decaf-ts/injectable-decorators` | `1.22.0` | `1.22.0` | `v1.22.0` | none | (a) |
| 7 | `@decaf-ts/as-zod` | `1.17.1` (override) | `1.17.1` | `v1.17.1-1-g1dd7e81` | 1 — CI/README only | (b) |
| 8 | `@decaf-ts/db-decorators` | `0.21.0` | `0.21.0` | `v0.21.0` | none | (a) |
| 9 | `@decaf-ts/transactional-decorators` | `0.15.0` (override) | `0.15.0` | `v0.15.0` | none | (a) |
| 10 | `@decaf-ts/core` | `^0.40.0` | `0.40.0` | `v0.40.0` | none | (a) |
| 11 | `@decaf-ts/crypto` | `0.18.0` (override) | `0.18.0` | `v0.18.0-1-gca6979d` | 1 — dependency bump only | (b) |
| 12 | `@decaf-ts/for-http` | `0.24.0` (override) | `0.24.0` | `v0.24.0` | none | (a) |
| 13 | `@decaf-ts/ui-decorators` | `0.24.0` | `0.24.0` | `v0.24.0-2-ga950e07` | **2 — plugin API split** | **(c)** |
| 14 | `@decaf-ts/for-couchdb` | `0.19.0` (override; workspace `0.19.2`) | `0.19.2` | `v0.19.2` | none | (a) |
| 15 | `@decaf-ts/for-nano` | `^0.18.0` (override) | `0.18.1` | `v0.18.1` | none | (a) |
| 16 | `@decaf-ts/for-typeorm` | `^0.18.1` (override) | `0.18.1` | `v0.18.1` | none | (a) |
| 17 | `@decaf-ts/for-nest` | `0.20.0` | `0.20.0` | `v0.20.0` | none | (a) |
| 18 | `@decaf-ts/styles` | `0.8.4` (override) | `0.8.4` | `v0.8.4` | none | (a) |
| 19 | `@decaf-ts/integrations` | `0.16.6` | `0.16.6` | `v0.16.6-2-ga5d8f9e` | **2 — backend plugin contract (+ redis)** | **(c)** |
| 20 | `@decaf-ts/as-graph` | `0.11.5` | `0.11.5` | `v0.11.5` | none | (a) |
| 21 | `@decaf-ts/for-angular` | `file:../for-angular/dist/lib` | `0.15.4` | `v0.15.4-4-g471c3796` | **4 — gen-ui renderers** | **(c)** |
| 22 | `@decaf-ts/harness` | — | unpublished (404) | `0.1.0` | delivery target | publish **(5)** |
| 23 | `@decaf-ts/harness-plugin-sdk` | not a harness runtime dep | unpublished (404) | `0.1.0` | authoring SDK | publish **(4)** |

Working-tree caveat: the umbrella currently has uncommitted dependency-range drift in several submodules
(e.g. `as-graph`, `core`, `crypto`, `for-angular`) from the concurrent SAA-1741 lane. Those are **not**
committed releases and are not part of this verdict; the table uses each submodule's committed `HEAD`.

## 2. Concrete evidence for the three (c) modules

### 2.1 `@decaf-ts/ui-decorators` — `0.24.0` → `0.25.0`

- Local `master` is **2 commits past the `v0.24.0` tag**, ending at `a950e07 "SAA-2210 phase 1: plugin API
  split"`. That commit adds `src/plugin/{constants,decorators,define,errors,index,manifest,types}.ts` and the
  `"./plugin"` entry in `package.json#exports` (+2,313 lines).
- The published `0.24.0` tarball's `exports` keys are only `"."` and `"./user-requests"`; there is no
  `lib/esm/plugin` directory. The `./plugin` subpath **does not resolve** against npm `0.24.0`.
- The harness consumes it heavily: **52** import specifiers for `@decaf-ts/ui-decorators/plugin` across
  `src/`, `plugins/*`, and `harness-plugin-sdk/` (e.g. `src/backend/plugins/contributions/ContributionRegistry.ts`,
  `plugins/gen-ui/src/shared/models/genui-settings.model.ts`, `harness-plugin-sdk/src/index.ts`). Imported
  symbols include `PLUGIN_API_VERSION`, `@panel`/`@page`/`@flow`/`@theme`/`@locale`, `collectPluginContributions`,
  `definePlugin`/`defineBundle`, `PluginContribution`, `PanelContribution`, `LocaleNamespaceContribution`,
  `ThemeContribution`, `PluginError`.

### 2.2 `@decaf-ts/integrations` — `0.16.6` → `0.17.0`

- Local `master` is **2 commits past `v0.16.6`**, ending at `a5d8f9e "SAA-2210 phase 1: plugin API split"`.
  It adds `src/plugins/harness.ts` (670 lines, the backend-plugin manifest/context/host contract) and
  re-exports it from `src/backend/plugins/index.ts`.
- The published `0.16.6` **does** have a `./plugins` subpath, but that is the older BI-dashboard embed
  surface (`contract`, `kibana`, `superset`). Symbols the harness needs —
  `isBackendPluginContribution`, `isBackendPluginManifestEntry`, `BACKEND_PLUGIN_API_VERSION`,
  `BackendPluginContext`, `BackendPluginManifestEntry` — are **absent** from the published `lib/`.
- `harness-plugin-sdk/src/backend.ts` imports the guards from `@decaf-ts/integrations/plugins`; the SDK is
  the public authoring surface for plugin manifests.

### 2.3 `@decaf-ts/for-angular` — `0.15.4` → `0.15.5`

- Local `master` is **4 commits past `v0.15.4`** (`471c3796`), including `7413bafb "SAA-2210 phase 10b:
  for-angular gen-ui additive renderers"` and `8eac5b92 "SAA-2265: bound gen-ui axis ticks and validate
  event colours"`. The diff adds `src/gen-ui/components/renderers/{genui-schedule,genui-gantt,genui-social-post}`,
  `src/gen-ui/schedule-data.ts`, `src/gen-ui/social-text.ts`, `src/gen-ui/i18n/`, and exports them from
  `src/gen-ui/index.ts`.
- Published `0.15.4`'s `gen-ui` entry has none of `GenuiScheduleComponent`, `GenuiGanttComponent`,
  `GenuiSocialPostComponent`, `repairSchedule`, or `generateAxisTicks`.
- The harness's `plugins/gen-ui` server side **emits** those kinds: `src/shared/genui/spec.ts` defines
  `GenuiSchedule`/`GenuiGantt`, and `src/shared/genui/guard.ts` repairs `case 'schedule': case 'gantt'`.
  `plugins/gen-ui/README.md` and the harness `README.md`/`workdocs/5-HowToUse.md` state that the browser
  renderer ships separately as `@decaf-ts/for-angular/gen-ui`. So rendering the delivered gen-ui output
  requires the renderers that only exist after `v0.15.4`.
- The harness pins `for-angular` to `file:../for-angular/dist/lib`. That local Angular build reports
  `version: 0.15.3` in its `package.json` yet its `fesm2022/...gen-ui.mjs` contains the post-`v0.15.4`
  renderers. It is an unpublishable local artifact, so the pin is a hard publish blocker independent of the
  renderer gap.

## 3. Dependency-correct publish order and exact commands

Order respects the real dependency edges: `integrations → ui-decorators`; `for-angular → ui-decorators`;
`harness-plugin-sdk → ui-decorators + integrations`; `harness` uses all three. `as-graph` and the rest of the
closure do **not** need republishing for the harness: the harness root `overrides` already force the new
`ui-decorators`/`integrations` versions across the whole transitive tree.

```bash
# 0. prep: on each repo's master, after review/publish authorization.
# Each `npm run release` (= tag-release) bumps package.json, commits, tags, pushes,
# creates the GitHub release, and publish-on-release runs `npm publish`.

# 1. ui-decorators 0.24.0 -> 0.25.0  (must be before integrations / for-angular / SDK)
(cd decaf-ts/ui-decorators && git checkout master && git pull)
(cd decaf-ts/ui-decorators && npm run release -- minor "SAA-2308 plugin API split")

# 2. integrations 0.16.6 -> 0.17.0  (before for-angular / SDK)
(cd decaf-ts/integrations && git checkout master && git pull)
(cd decaf-ts/integrations && npm run release -- minor "SAA-2308 backend plugin contract")

# 3. for-angular 0.15.4 -> 0.15.5  (before harness; harness now pins ^0.15.5)
(cd decaf-ts/for-angular && git checkout master && git pull)
(cd decaf-ts/for-angular && npm run release -- patch "SAA-2308 gen-ui additive renderers")

# 4. harness-plugin-sdk 0.1.0 (first publish; nested workspace in the harness repo,
#    NOT auto-published by the harness root publish-on-release)
(cd decaf-ts/harness && npm --workspace @decaf-ts/harness-plugin-sdk run prepare-release)
(cd decaf-ts/harness && npm --workspace @decaf-ts/harness-plugin-sdk publish --access public)

# 5. harness 0.1.0 (always last)
(cd decaf-ts/harness && git checkout master && git pull)
(cd decaf-ts/harness && npm run release -- v0.1.0 "SAA-2308 initial harness release")
```

After step 3 (and again after step 5) regenerate the harness lockfile with `npm install` and commit the
result in the release commit; the current harness lock was already stale relative to `package.json` before
this change (it did not list the `harness-plugin-sdk` workspace), so it could not be validated against
unpublished versions here.

`for-angular`'s own `package.json` version bump is performed by `tag-release`; no manual submodule
`package.json` edit of the version field is required to make the release executable.

## 4. Plugin-code provenance — where the plugin code comes from

### 4.1 `@decaf-ts/ui-decorators/plugin` (new in the 0.25.0 target)

The standalone, DOM-free **front-end plugin API**: API version constants (`PLUGIN_API_VERSION = 2`,
`SUPPORTED_PLUGIN_API_VERSIONS`), contribution kinds (`panel`, `page`, `flow`, `theme`, `locale`),
capabilities, panel/slot vocabulary (`PANEL_LAYERS`, `PANEL_WIDTH_PRESETS`, `PANEL_POINTER_EVENTS`), the
contribution decorators (`@panel`, `@page`, `@flow`, `@theme`, `@locale`) and collectors
(`collectPluginContributions`, `getPluginContributions`, `isPluginDecorated`), the `definePlugin`/
`defineBundle` helpers, the `PluginError`/`PluginManifestError` hierarchy, `parsePluginManifest`/
`isPluginManifest`, and the contribution types (`PluginContribution`, `PanelContribution`,
`PageContribution`, `FlowStepContribution`, `ThemeContribution`, `LocaleNamespaceContribution`,
`PluginContext`, `PluginDefinition`, `PluginBundle`). It imports no Angular or DOM APIs.

### 4.2 `@decaf-ts/integrations/plugins` (new exports in the 0.17.0 target)

The existing BI embed surface (`contract`, `kibana`, `superset`) plus the **backend plugin harness
contract**: `BACKEND_PLUGIN_API_VERSION = 2`, `BACKEND_PLUGIN_TRUST_MODEL = "process"`, backend
capabilities/states/contribution-kinds, `BackendPluginManifestEntry`, `BackendPluginManifest`,
`BackendPluginDescriptor`, `BackendPluginContribution`, `BackendPluginContext`, `BackendPluginEventBus`,
`BackendPluginHost`, `BackendPluginInstaller`, and the guards `isBackendPluginContribution` /
`isBackendPluginManifestEntry`. Pure contract code with no imports of its own.

### 4.3 `@decaf-ts/harness-plugin-sdk`

The public authoring SDK at `harness/harness-plugin-sdk` (`@decaf-ts/harness-plugin-sdk@0.1.0`, **not**
`private`). It has no harness-runtime dependency; it depends only on the two API packages above. Exports:
`"."` (re-exports `@decaf-ts/ui-decorators/plugin` plus `definePlugin`/`defineBundle`), `"./shared"`
(contribution models), `"./testing"` (mock plugin context + assertions), `"./backend"` (re-exports
`@decaf-ts/integrations/plugins`). It is imported by the published docs/skills and its own tests — not by the
harness runtime and not by the six shipped plugins. Because the harness tarball's `files` are
`lib`, `dist`, `skills`, publishing the harness alone does not ship the SDK, so the SDK **must** be its own
standalone publish (`0.1.0`) if external authors are expected to install it.

### 4.4 The six harness plugins

They live at `harness/plugins/{files,gen-ui,memory,modlens,terminal,workflow}` as npm-workspace packages with
`private: true`: `@decaf-ts/harness-{files,genui,memory,modlens,terminal,workflow}`. Their source imports the
published API subpaths directly (`@decaf-ts/ui-decorators/plugin`, `@decaf-ts/integrations/plugins`), not the
SDK. `npm run build:plugins` builds each to `plugins/*/lib` (ESM entry `lib/esm/index.js`, matching each
package's `decaf.plugin` v2 manifest). They are private, so they get no independent npm release and
no independent version.

Packaging nuance (verified with `npm pack --dry-run`): the harness tarball (`files: lib, dist, skills`)
carries the compiled **client** UI under `dist/client` but does **not** contain `plugins/*` or
`harness-plugin-sdk` as package directories. At runtime the harness discovers plugins by package name from
`plugins.roots`, `process.cwd()/node_modules`, and `~/.decaf-harness/plugins`. So "no separate publish" is
correct, but "physically bundled inside the `@decaf-ts/harness` npm tarball" is only true for the client UI;
the server plugin workspaces must be present in the deployment (repo/Docker/managed plugin root) or added to
the harness package. This is a packaging note, not a release-order item.

### 4.5 How the workspace resolution masks the missing published versions

The harness builds and tests today because module resolution points at local workspace code, not the registry:

- `@decaf-ts/ui-decorators` and `@decaf-ts/integrations` resolve to the umbrella submodule working trees,
  whose `package.json#exports` already include `./plugin` / the new `./plugins` exports.
- `@decaf-ts/for-angular` resolves through `file:../for-angular/dist/lib`, a local Angular build that already
  contains the post-`v0.15.4` gen-ui renderers (while mislabelling itself `0.15.3`).

A clean registry install would therefore fail in three different ways: `@decaf-ts/ui-decorators/plugin` would
not resolve at all against `0.24.0`; `@decaf-ts/integrations/plugins` would resolve but miss the backend
guards in `0.16.6`; and `@decaf-ts/for-angular/gen-ui@0.15.4` would lack the new renderers. That masking is
exactly why the earlier read-only pass ("all pins are satisfied") reached the wrong verdict.

## 5. Harness manifest corrections applied

Applied in the same harness commit as this document (single commit on `master`, no push, no branch/PR):

| File | Key | Before | After |
| ---- | --- | ------ | ----- |
| `package.json` | `dependencies` + `overrides` `@decaf-ts/for-angular` | `file:../for-angular/dist/lib` | `^0.15.5` |
| `package.json` | `dependencies` + `overrides` `@decaf-ts/integrations` | `0.16.6` | `0.17.0` |
| `package.json` | `dependencies` + `overrides` `@decaf-ts/ui-decorators` | `0.24.0` | `0.25.0` |
| `harness-plugin-sdk/package.json` | `dependencies` `@decaf-ts/integrations` / `@decaf-ts/ui-decorators` | `^0.16.6` / `^0.24.0` | `^0.17.0` / `^0.25.0` |
| `plugins/{files,gen-ui,memory,modlens,terminal,workflow}/package.json` | `dependencies` `@decaf-ts/ui-decorators` | `0.24.0` | `0.25.0` |

`@decaf-ts/harness` stays `0.1.0` and is published last. `for-angular`'s target range is `^0.15.5`
(`>=0.15.5 <0.16.0` under pre-1.0 caret semantics). The exact `ui-decorators`/`integrations` pins are
`0.25.0` / `0.17.0`.

## 6. What was NOT done

- No `npm publish`, `npm version`, `tag-release`, `git push`, branch, or pull request was executed.
  Publishing is a governed external action and is still pending authorization.
- No submodule source or `package.json` was modified; the release tooling performs the version bump at
  publish time.
- `harness/upstream/**` was not touched (`git -C upstream/deepseek status --porcelain` empty; harness
  `git status --short upstream` empty).
- Single-final-gate: only tests were run for verification (no new QA/docs/security round).

## 7. Verification commands used

```bash
# ahead-of-publish checks (per module)
(cd decaf-ts/<module> && git describe --tags && git log --oneline <tag>..HEAD && git diff --stat <tag>..HEAD)
npm view @decaf-ts/<module> dist-tags.latest

# published-subpath checks (tarball, read-only)
npm pack @decaf-ts/ui-decorators@0.24.0 @decaf-ts/integrations@0.16.6 @decaf-ts/for-angular@0.15.4
# then inspect package/lib/esm and package.json#exports in the unpacked tarballs

# harness usage evidence
grep -rn "@decaf-ts/ui-decorators/plugin" harness/{src,plugins,harness-plugin-sdk}
grep -rn "@decaf-ts/integrations/plugins" harness/{src,plugins,harness-plugin-sdk}
grep -rn "case 'schedule'\|case 'gantt'" harness/plugins/gen-ui/src/shared/genui/guard.ts
```

## 8. Plugin distribution — recommendation (SAA-2309)

Addendum to §4.4. Re-checked read-only at harness `95d9e01`; **nothing was published, and no
`private` flag, `files` entry, or version was changed.**

### 8.1 Evidence

- `npm pack --dry-run` at `95d9e01`: 718 files, and the only top-level paths in the tarball are
  `LICENSE.md`, `README.md`, `dist`, `lib`, `package.json`, `skills`. There are **0** paths under
  `plugins/` and **0** under `harness-plugin-sdk/`. `dist` is the compiled client UI; `lib` is the
  compiled harness core/server.
- The six `plugins/*` workspaces (`@decaf-ts/harness-{files,genui,memory,modlens,terminal,workflow}`)
  are `private: true`, build with `npm run build:plugins` into `plugins/*/lib`, and are identified by
  name through each `package.json#decaf.plugin` (`apiVersion: 2`, `entry: ./lib/esm/index.js`).
- The harness root manifest does **not** declare any of the six as a dependency. `workspaces` only
  links them in a source checkout; it has no effect on a consumer of the published tarball.
- Discovery (`PluginLoaderService`) is mode-dependent (`PLUGINS__MODE`). In `source` mode the loader
  reads compiled packages from configured source roots (`PLUGINS__SOURCE_ROOTS__*`) or individual
  plugin directories in place. In `npm` mode it scans `plugins.roots` (`PLUGINS__ROOTS__*`; default
  `process.cwd()/node_modules`) plus the always-added install root `~/.decaf-harness/plugins`. `auto`
  prefers source when source roots are configured and falls back to `npm`. A package is discovered
  only when its `package.json` carries the `decaf.plugin` manifest.
- Consequence: a plain `npm install @decaf-ts/harness` with no other step yields **no discoverable
  server plugin packages**, because none are placed under the consumer's `process.cwd()/node_modules`
  or `~/.decaf-harness/plugins`. The client UI still ships under `dist/client`. A source checkout
  instead builds the plugins and boots in `source` mode: `npm run build && npm run build:plugins`
  then `node bin/harness.cjs web` (or `npm run mmpm` for every built plugin). See
  `workdocs/plugin-loading-modes.md`.

### 8.2 Options and trade-offs

| Option | What it takes | Upside | Cost / risk |
| ------ | ------------- | ------ | ----------- |
| **(a) Bundle built server plugins in the harness tarball** | Extend `files`/build output to ship `plugins/*/lib` (plus each manifest) and teach the loader defaults to scan inside the harness package directory. | One install ships everything; no new npm packages. | Packaging + discovery-code change; larger tarball and duplicate dependency surface; plugin updates ride the harness version; not needed for repo/Docker delivery. |
| **(b) Publish the six `@decaf-ts/harness-*` packages** | Drop `private`, add six releases to the set/order, and wire the harness manifest (`dependencies`/`optionalDependencies`) plus a discoverable install root. | Registry-native; plugins independently installable/upgradable by name. | Six more governed publishes and version lines; publishing alone does not make plain install discover them — the harness must depend on them; more release coordination. |
| **(c) Declare repo/Docker/managed plugin-root deployment the supported path** | Document only: build with `npm run build:plugins`, point `plugins.roots` at the built workspaces (or use a managed root / Docker image). | No publish/version/manifest change; matches how the harness is actually built, tested, and shipped; keeps the five-publish set. | `npm install @decaf-ts/harness` alone is not a complete server; operators must supply plugin packages. |

### 8.3 Recommendation: **(c)**, for the `0.1.0` delivery

Declare repo/Docker/managed plugin-root deployment the supported path. It is the only option that
needs no new publishes, no version churn, and no manifest or loader change, and it matches the
current build/test/deploy flow, where `npm run build:plugins` populates `plugins/*/lib` before boot.
Option (b) does not fix plain install by itself (the harness declares none of the six as
dependencies), so it is a manifest change plus six publishes, not just dropping `private`. Option (a)
is the right later step only if a single-package, self-contained npm install becomes a hard
requirement.

**Exact publish-order impact of (c): none.** The set/order stays exactly §3:

1. `ui-decorators 0.25.0` → 2. `integrations 0.17.0` → 3. `for-angular 0.15.5` →
4. `harness-plugin-sdk 0.1.0` → 5. `harness 0.1.0` (last). The six plugin packages stay `private`
and unpublished.

If (b) is later chosen, the set grows to eleven: steps 1–3 and the SDK unchanged, then the six
`@decaf-ts/harness-*` packages (any internal order after `ui-decorators`/`integrations`), then the
harness last. If (a) is later chosen, the publish set stays at five but the harness `files`, build
output, and loader defaults change.

### 8.4 Decision request

This is a product/distribution decision, not a release-order bug: **is "a plain
`npm install @decaf-ts/harness` yields a working server with its plugins" a `0.1.0` requirement?**
Recommendation: **no** — ship (c) for `0.1.0`; revisit (a) if single-package install must
self-contain plugins, or (b) if the plugin packages must be independently installable by name.
No repository-setting change was made in SAA-2309.

**Resolution (2026-12-03):** the board selected **option (c)** — repo/Docker/managed
plugin-root deployment is the supported path for `0.1.0`. Therefore the §8.3 publish-order
impact stands unchanged: five packages, harness last, six plugin packages `private` and
unpublished. No `private` flag, `files` entry, version, manifest, or loader change follows
from this decision; (a)/(b) remain future options only if single-package install or named
plugin installs become requirements.

---

## 9. Revision 3 creator-mode publish set (SAA-2316)

Supersedes the publish set and order in §3 and the §8.3 impact statement; the
§1/§2 evidence and §8 distribution decision (option **c**) still apply. Re-checked
against the WS-A/WS-B/WS-C working trees. **Nothing was published, pushed,
branched, or opened as a PR for this revision.**

| Order | Package | Target | Status | Why |
| ----: | ------- | ------ | ------ | --- |
| 1 | `@decaf-ts/ui-decorators` | `0.25.0` | **already released** | New public `./plugin` subpath consumed by the SDK, plugins, and client. |
| 2 | `@decaf-ts/integrations` | **`0.18.0`** | to publish | Adds the generic `./plugins/sdk` authoring SDK and the `./plugins/cli` scaffolder (embedded template fallback) on top of the `./plugins` backend contract. |
| 3 | `@decaf-ts/for-angular` | **`0.16.0`** | **already released** | Additive gen-ui renderers (`schedule`/`gantt`/`social-post`). `0.16.0` is the actual registry target; there is no `0.15.5` (404). |
| 4 | `@decaf-ts/harness-plugin-sdk` | **`0.2.0`** | to publish | Thin harness adapter over `@decaf-ts/integrations/plugins/sdk`; adds only the harness `BundleContext` test mock, endpoint-shaped catalog re-exports, and harness assertions. |
| 5 | `@decaf-ts/harness` | `0.1.0` | to publish | Delivery target; always last. Still unpublished. |

**Dependency rationale.** `harness-plugin-sdk@0.2.0` re-exports
`@decaf-ts/integrations/plugins/sdk`, so integrations `0.18.0` must land before
it. The harness runtime still imports only `@decaf-ts/ui-decorators/plugin` and
`@decaf-ts/integrations/plugins` directly; it does **not** import the SDK.
While `integrations@0.18.0` is unpublished, the harness `package.json` declares
`@decaf-ts/integrations` as `file:../integrations` in both `dependencies` and
`overrides`, so the lock resolves the local submodule at `0.18.0`; after step 2
publishes `0.18.0`, both specs revert to the exact registry pin `"0.18.0"` and
the lock is regenerated.

**Plugin packages.** Creator skills ship from one public package:

- `@decaf-ts/harness-creator` — five first-party creator skills + theme plus an
  optional gated decaf-ts subset. The only package with a `@decaf-ts/with-ai`
  edge, and only as a `devDependencies` build input plus an optional
  `peerDependencies` entry. Runtime decryption uses `@decaf-ts/crypto`.
  Published as the merged `0.2.0` package.
- `@decaf-ts/harness-creator-full` — removed; the split is retired.
- The six capability plugins (`@decaf-ts/harness-{files,genui,memory,modlens,terminal,workflow}`)
  stay `private: true` and unpublished (option **c** above).

**No root `create-decaf-plugin` package remains.** The standalone
`create-decaf-plugin/` workspace is gone; scaffolding now ships from
`@decaf-ts/integrations/plugins/cli` (bin `create-decaf-plugin` /
`decaf-plugin`) with an embedded template under
`integrations/templates/plugin/v2`.

**Open item — dedicated template repository.** The scaffolder defaults to
`DEFAULT_TEMPLATE_SOURCE = { repo: "decaf-ts/decaf-plugin-templates", path: "plugin/v2", ref: "v2.0.0" }`
with an embedded fallback. A read-only `git ls-remote` could not confirm that
repository exists (GitHub prompted for credentials in this environment), so the
decision is recorded as **open**: either create/publish the dedicated
`decaf-ts/decaf-plugin-templates` repo at `plugin/v2` / `v2.0.0`, or switch the
default to an existing source. Until then the embedded template is the working
fallback and no registry publish is required for it.

**Verification state (SAA-2321, 2026-12-03).** The harness manifest pins
`@decaf-ts/for-angular` to `^0.16.0` in both `dependencies` and `overrides`, and
`package-lock.json` resolves `node_modules/@decaf-ts/for-angular` to the
registry `0.16.0` tarball (with integrity). The resolved version satisfies the
pin under pre-1.0 caret semantics (`^0.16.0` accepts `>=0.16.0 <0.17.0`), and
the stale `file:../for-angular/dist/lib` / `0.15.3` entry is gone.
`@decaf-ts/ui-decorators` stays pinned and resolved at registry `0.25.0`.

`@decaf-ts/integrations@0.18.0` is still unpublished (registry latest `0.17.0`;
`0.18.0` returns 404), so the manifest declares `@decaf-ts/integrations` as
`file:../integrations` in `dependencies` and `overrides`, and the lock records
`version 0.18.0`, `resolved: file:../integrations`.
`@decaf-ts/harness-plugin-sdk` is the in-repo workspace (`0.2.0`, lock
`link: true`), not a registry fetch, so it follows the release order without a
fabricated registry entry.

A clean install **today** therefore requires the umbrella checkout with the
`integrations` submodule present and built (`lib/`, `dist/`, `bin/`,
`templates/`); `NODE_ENV=development npm ci` passes against this lock in that
state. **After step 2 publishes `integrations@0.18.0`**, change the harness
`dependencies` and `overrides` integrations spec back to the exact `"0.18.0"`
pin and regenerate the lock; from then on a plain `npm ci` needs no local
submodule. `for-angular` needs no such caveat because `0.16.0` is already on
the registry.

**Discrepancy found at WS-E verification (resolved against `0.16.0` by
SAA-2321).** `npm view @decaf-ts/for-angular versions` reports `0.15.0`–`0.15.4`
then `0.16.0`, with `0.16.0` as `latest`; `@decaf-ts/for-angular@0.15.5` returns
404. The `for-angular` working tree is tagged `v0.16.0` and its
`dist/lib/package.json` is `0.16.0`. Resolution: the harness manifest now pins
`^0.16.0` in both places and the lock resolves registry `0.16.0`, so the
previous `^0.15.5` range plus the stale `file:`/`0.15.3` lock entry are gone. No
`0.15.5` will be published. This was a dependency-metadata correction, not a
plugin-code change.

---

## 10. Revision 4 — Phase 0.1 `BundledSkillProvider` relocation (SAA-2460)

Supersedes the `@decaf-ts/integrations` target stated in §3 and §9 for this
delivery. Board direction (comment `6430050f` on SAA-1741, relayed on SAA-2460):
the removal of `BundledSkillProvider` from `@decaf-ts/integrations` ships as a
**minor**, not a major. Nothing was published, pushed, branched, or opened as a
PR for this revision; publishing remains board-owned.

| Order | Package | Current HEAD | Target | Bump | Why |
| ----: | ------- | ------------ | ------ | ---- | --- |
| 1 | `@decaf-ts/ui-decorators` | released | released | — | Unchanged by Phase 0.1; prerequisite for the SDK. |
| 2 | `@decaf-ts/integrations` | `1.0.0` | **`1.1.0`** | minor | Removes the generic-SDK `./plugins/sdk/skills` surface (`BundledSkillProvider`, `createBundledSkillProvider`); callers import the canonical provider from the harness SDK. **Do not ship `2.0.0`.** |
| 3 | `@decaf-ts/harness-plugin-sdk` | `0.2.0` | **`0.3.0`** | minor, additive | Adds the canonical `BundledSkillProvider` at `./skills` (plus a root export). Existing exports preserved. |
| 4 | `@decaf-ts/harness` | — | patch/minor | — | `src/core/skills/BundledSkillProvider.ts` becomes a one-line re-export shim from `@decaf-ts/harness-plugin-sdk/skills`; keep for one minor for back-compat, then delete. |
| 5 | `@decaf-ts/harness-creator` | `0.2.0` | **`0.2.0`** (merged) | — | Single merged creator package (five skills + theme). `@decaf-ts/harness-creator-full` is removed (§9). |

**Canonical source and compatibility.** The single implementation is
`harness/harness-plugin-sdk/src/skills/BundledSkillProvider.ts`, exported from
`./skills` and the SDK root. There is no second implementation. The integrations
copy is deleted and no new integrations shim is added; the only compatibility
shim is the harness-core re-export above. Workflow and creator import the
provider from the harness SDK.

**Dependency notes.** The SDK keeps `@decaf-ts/integrations: ^1.0.0`, which
`1.1.0` satisfies, so the minor removal needs no SDK dependency-range change.
The harness root, workflow, and creator declare
`@decaf-ts/harness-plugin-sdk: ^0.3.0`. The steward's single install must
refresh the lockfiles; publishing is still a governed board action.

**Version notes.** Integrations `1.0.0 -> 1.1.0` (minor, board-corrected
posture). Harness SDK `0.2.0 -> 0.3.0` (additive `./skills`). The merged
`@decaf-ts/harness-creator` stays `0.2.0`; `@decaf-ts/harness-creator-full` is
removed. Phase 0.1 test migration/execution is delegated to SAA-2466; no publish
follows from this document.

---

## 11. Delivered-tree confirmation — SAA-2828 final gate (2026-12-06)

This section confirms — it does not change — the §10 publish set and order
against the Phase 0–6 delivery candidate: umbrella `cb2b3b8`, harness `51a6db7`,
integrations `3d5fe2b`, `harness/upstream/**` clean at all eight pins. Nothing
was published, pushed, tagged, branched, or opened as a PR. Publishing remains
board-owned.

### 11.1 Publish set and order (unchanged from §10)

1. `@decaf-ts/ui-decorators` — already released (delivered `1.0.0`); prerequisite for the SDK.
2. `@decaf-ts/integrations` — target `1.1.0` (minor; removes the generic-SDK `./plugins/sdk/skills` surface).
3. `@decaf-ts/harness-plugin-sdk` — target `0.3.0` (additive canonical `./skills` `BundledSkillProvider`).
4. `@decaf-ts/harness` — `0.1.0`, always last.
5. `@decaf-ts/harness-creator` — `0.2.0` (merged; `harness-creator-full` retired).

`@decaf-ts/for-angular` is **already released** (`1.0.0`) and is not in the
publish set; the harness consumes it as the registry range `^1.0.0`.

### 11.2 Version pins at the delivered tree

| Package | Delivered version | Harness declaration | Lock resolution |
|:--|:--|:--|:--|
| `@decaf-ts/ui-decorators` | `1.0.0` | `^1.0.0` | registry `1.0.0` |
| `@decaf-ts/integrations` | `1.1.0` (submodule) | `^1.0.0` | registry `1.0.0` (target `1.1.0` still unpublished; lock refreshes after step 2) |
| `@decaf-ts/for-angular` | `1.0.0` | `^1.0.0` | registry `1.0.0` |
| `@decaf-ts/harness-plugin-sdk` | `0.3.0` | `^0.3.0` | workspace link (`harness-plugin-sdk`) |
| `@decaf-ts/harness` | `0.1.0` | — | root `0.1.0` |
| `@decaf-ts/harness-creator` | `0.2.0` | workspace | workspace link (`plugins/creator`) |
| six parity plugins (`files`, `genui`, `memory`, `modlens`, `terminal`, `workflow`) | `0.1.0` | workspace | not published |
| `@decaf-ts/harness-office` | `0.1.0` | workspace | **absent from `package-lock.json`** |

`@decaf-ts/harness-plugin-sdk@0.3.0` depends on `@decaf-ts/integrations@^1.0.0`
and `@decaf-ts/ui-decorators@^1.0.0`; `1.1.0` satisfies the SDK range, so the
integrations minor needs no SDK range change (matches §10).

### 11.3 `file:` pins — resolved

There are **no `file:` pins** in `harness/package.json` or
`harness/package-lock.json` at the delivered tree. The historical
`file:../for-angular/dist/lib` and `file:../integrations` specs from §3/§9 are
gone: `for-angular` (`^1.0.0`), `ui-decorators` (`^1.0.0`), and `integrations`
(`^1.0.0`) all resolve from the registry. The only local links are the explicit
npm workspaces (`harness-plugin-sdk`, `plugins/*`).

### 11.4 Mismatches recorded (advisory only; no source change in this gate)

1. **Plugin count and privacy flag.** §4.4 and §9 describe "six capability
   plugins" that are `private: true` and unpublished. The delivered tree has
   **seven** capability plugin packages (the six plus `@decaf-ts/harness-office`)
   and **none of them carries `private: true`** — all declare `0.1.0` and are
   therefore publishable as written. This does not change the §8 option-(c)
   recommendation (repo/Docker/managed plugin-root deployment) or the publish
   set; it is a manifest-posture mismatch for the board to confirm. Restoring
   `private: true` is a `package.json` (source) change, out of scope for the
   docs gate.
2. **`office` not in `build:plugins` or the lockfile.** `package.json`
   `build:plugins` builds the six parity plugins plus `harness-creator`, but not
   `plugins/office`; `package-lock.json` has no workspace entry for
   `@decaf-ts/harness-office`. The plugin has a prebuilt `lib/esm` and builds
   with `npm --prefix plugins/office run build`; wiring it into `build:plugins`
   and regenerating the lock is a follow-up (source/build) item.
3. **Historical tarball text.** §4.3 and §8.1 describe the harness `files` as
   `lib, dist, skills`; the delivered root manifest `files` is `["lib","dist"]`.
   Those sections are historical (pre-`creator` merge) and not current posture.

---

## 12. Board-manual ordered release list — final (SAA-2931, 2026-12-06)

Authoritative for the board's manual publish run (interaction `24783668`, 2026-12-06T12:28Z):
the board publishes, starts from `@decaf-ts/injectable-decorators`, keeps the harness
manifests on `@decaf-ts/*` package notation, and updates pins as each release lands.
**Nothing was committed, pushed, tagged, branched, or published by the agent.** Tree pins:
umbrella `cb2b3b8`, harness `51a6db7` (+ Phase 0–6 + SAA-2867 hardening), integrations
`3d5fe2b` (`1.1.0`); `harness/upstream/**` untouched (0 dirty; 8/8 pins current).

### 12.1 Manifest normalization applied (uncommitted)

Board direction: "revert them back to the `@decaf-ts/*` notation (i'll update them as i
release)". Applied to `harness/package.json`, `harness/harness-plugin-sdk/package.json`,
and `harness/plugins/{creator,files,gen-ui,memory,modlens,terminal,workflow}/package.json`:

- `@decaf-ts/decoration`: `"0.20.2"` -> `"^1.0.0"` — 9 occurrences in 8 files
  (root `dependencies` + root `overrides`; one dependency each in the seven plugins).
  Decoration `1.0.0` is published (2026-12-05) and is **code-identical** to `0.20.2`
  (empty `src` diff between the tags), so this is a range-alignment, not an API change.
- Every `@decaf-ts/*` entry is now a package name + SemVer range. No `file:`, `link:`,
  `workspace:`, git, or tarball spec remains. Remaining exact pins are all published:
  `as-zod 1.17.1`, `db-decorators 0.21.0`, `decorator-validation 1.26.0`,
  `for-testing 1.4.0`, `injectable-decorators 1.22.0`, `transactional-decorators 0.15.0`,
  `with-ai 2.11.0`.
- `@decaf-ts/integrations` stays `^1.0.0` — **not** pre-bumped to `^1.1.0`; the board
  bumps it after publishing `1.1.0`.
- No `package.json` `version` field changed. `package-lock.json` not regenerated
  (post-publish refresh only, §12.4).

### 12.2 Ordered release list (dependency-first)

Prerequisites (already at target on npm, no release unless the board re-tags):

| # | Package | npm now | local | target | action | rationale |
|--:|:--|:--|:--|:--|:--|:--|
| P1 | `@decaf-ts/decoration` | `1.0.0` | `1.0.0` | `1.0.0` | already published | Base of the graph; `1.0.0` == `0.20.2` code. |
| P2 | `@decaf-ts/logging` | `1.0.0` | `1.0.0` | `1.0.0` | already published | SAA-2712 pino/structured-emit fixes are in `1.0.0`. |
| P3 | `@decaf-ts/decorator-validation` | `1.26.0` | `1.26.0`* | `1.26.1` | **MUST** — release first | Published tarball declares `decoration ^0.20.0`; working tree declares `^1.0.0`. Patch for the dependency-range bump. |

\* local version unchanged; the board's dependency update (working tree) is uncommitted.

Release set, starting at the board's anchor `@decaf-ts/injectable-decorators`:

| # | Package | npm now | local | target | action | rationale |
|--:|:--|:--|:--|:--|:--|:--|
| 1 | `@decaf-ts/injectable-decorators` | `1.22.0` | `1.22.0`* | `1.22.1` | **MUST** | Patch: `decoration ^1.0.0` dependency-range bump only. |
| 2 | `@decaf-ts/as-zod` | `1.17.1` | `1.17.1`* | `1.17.2` | **MUST** | Patch: `decoration ^1.0.0`. |
| 3 | `@decaf-ts/db-decorators` | `0.21.0` | `0.21.0`* | `0.21.1` | **MUST** | Patch: `decoration ^1.0.0` + `logging ^1.0.0`. |
| 4 | `@decaf-ts/transactional-decorators` | `0.15.0` | `0.15.0`* | `0.15.1` | **MUST** | Patch: `decoration ^1.0.0` + `logging ^1.0.0`. |
| 5 | `@decaf-ts/core` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump; published `src` is already identical to local HEAD. |
| 6 | `@decaf-ts/crypto` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump. |
| 7 | `@decaf-ts/for-http` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump. |
| 8 | `@decaf-ts/ui-decorators` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump; prerequisite for the SDK/harness. |
| 9 | `@decaf-ts/for-couchdb` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump (harness override + lock closure). |
| 10 | `@decaf-ts/for-nano` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump. |
| 11 | `@decaf-ts/for-typeorm` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump. |
| 12 | `@decaf-ts/for-nest` | `1.0.0` | `1.0.0` (+SAA-2712) | `1.1.0` | **OPTIONAL** | Minor: adds `NestLoggerAdapter` (SAA-2712) + dependency bump. The harness imports only `DecafRequestContext`/`Service` from `for-nest`, never the logger adapter, so no harness code requires it; release it to publish the new adapter and align the range. |
| 13 | `@decaf-ts/styles` | `1.0.0` | `1.0.0` | `1.0.0` | none | No `@decaf-ts/*` dependency and no unpublished delta; skip. |
| 14 | `@decaf-ts/integrations` | `1.0.0` | `1.1.0` | `1.1.0` | **MUST** | Minor (board posture): removes the generic-SDK `./plugins/sdk/skills` `BundledSkillProvider` surface + dependency bump. Published `1.0.0` lacks the local source. |
| 15 | `@decaf-ts/as-graph` | `0.12.0` | `0.12.0`* | `0.12.1` | **MUST** | Patch: dependency-range bump. |
| 16 | `@decaf-ts/for-angular` | `1.0.0` | `1.0.0`* | `1.0.1` | **MUST** | Patch: dependency-range bump; harness client consumes the registry range. |
| 17 | `@decaf-ts/harness-plugin-sdk` | unpublished | `0.3.0` | `0.3.0` | **MUST** | First publish (additive canonical `./skills` `BundledSkillProvider`). |
| 18 | `@decaf-ts/harness-creator` | unpublished | `0.2.0` | `0.2.0` | **OPTIONAL** | First publish; only needed if creator is distributed standalone (otherwise it ships as a workspace plugin). |
| 19 | `@decaf-ts/harness` | unpublished | `0.1.0` | `0.1.0` | **MUST — always last** | Delivery target. |

Dev-only (not installed for a published harness): `@decaf-ts/utils 2.3.0 -> 2.3.1` and
`@decaf-ts/for-testing 1.4.0 -> 1.4.1` (patch; `logging ^1.0.0`) — **optional**. The
transitive `@decaf-ts/cli 0.14.1` in the harness lock is a dev dependency of
`integrations` and is **not** harness-required, so it is excluded.

### 12.3 Why the closure needs the patches (single-instance install)

The board's dependency update bumps `decoration` to `^1.0.0` and `logging` to `^1.0.0` in
every closure submodule (working tree; uncommitted). The published tarballs still declare
`decoration ^0.20.x` / `logging ^0.30.x`, so a fresh `npm install` of the harness (which now
declares `decoration ^1.0.0`) would place `decoration@1.0.0` at the root and nest
`0.20.x` under the closure packages — two module instances, i.e. two decorator/metadata
registries. Republishing the closure with the new ranges (or, minimally, keeping the
harness on `^0.20.2`) restores a single instance. **Minimal harness publish set** if the
dependency-update propagation is deferred: `integrations@1.1.0` -> `harness-plugin-sdk@0.3.0`
-> `harness-creator@0.2.0` (optional) -> `harness@0.1.0`.

### 12.4 Board-manual publish + pin-update protocol

1. In each repo, commit the board's dependency update and the tag-release version bump, then
   run the repo's `npm run release` (= `tag-release`), one package at a time in §12.2 order.
2. After each publish, update the harness/SDK/plugin manifest pin to the new range in the same
   order. Keep `@decaf-ts/integrations` at `^1.0.0` until `1.1.0` is published, then bump it to
   `^1.1.0`. Update the remaining exact pins (`db-decorators`, `decorator-validation`,
   `injectable-decorators`, `as-zod`, `transactional-decorators`) to the new patch ranges as they
   release, or they will keep resolving the pre-update tarball.
3. Never pre-bump a pin to an unpublished version; update it as each release lands.
4. `@decaf-ts/harness` is always last; its workspace packages (`harness-plugin-sdk`,
   `harness-creator`, `plugins/*`) publish after their source is committed.
5. **Post-publish lock refresh:** only after the integrations/closure/SDK/harness publishes,
   run `npm install` in `harness/` to refresh `package-lock.json` to the new ranges. Do not
   regenerate the lock before publishing (it would resolve registry versions that do not exist
   yet).

### 12.5 Delivery inventory re-confirmation (rev 4 + current drift)

- **harness** (HEAD `51a6db7`): `git add -A` = **1264 files, +160,637 / −4,591** (1044 A,
  187 M, 23 D, 10 R). Same 1264-file set as rev 4; the diffstat delta vs rev-4 (`+160,497`) is
  the decoration pin normalization (9 lines), the 10:44Z `package-lock.json` refresh, and this
  §12 addition.
- **integrations** (HEAD `3d5fe2b`): `git add -A` = **296 files, +43,760 / −731** =
  **258 intended** (`+37,067 / −727`) + **38 foreign** (`+5,693 / −4`).
- **Foreign set is now 38, not 35.** Rev 4's 35 P4-03/P3-04 `triggers/comms/compression/devops`
  paths plus **3 devops test files added 08:04–08:05Z** (`tests/integration/devops/git.test.ts`,
  `tests/unit/devops/ssh.test.ts`, `tests/unit/devops/totp.test.ts`). All 38 are foreign to
  SAA-1741: exclude them with `git reset -q HEAD -- <the 38 paths>` before the integrations
  commit; **never revert them**.
- **umbrella:** temp-index commit = exactly **2 gitlinks** (`harness`, `integrations`),
  2 insertions / 2 deletions.
- **upstream:** `harness/upstream/**` clean (0 dirty); 8/8 pins current (`deepseek 841f76d3`,
  `sidebar 6e2d7f6d`, `memory acbd5b6b`, `gen-ui 28c4509b`, `workflow a8a7311f`,
  `terminal 4c1ecee7`, `modlens f5d3d0d6`, `files da602d1a`).

---

## 13. Scope-correct rev5 delivery — `for-http 1.0.1` is NOT required (SAA-2942, 2026-12-06)

This section supersedes the inventory numbers in §12.5 and corrects one dependency claim in
§12.2. Nothing was committed, pushed, tagged, branched, opened as a PR, or published.

### 13.1 `@decaf-ts/for-http 1.0.1` is not part of the SAA-1741 delivery

The only code in the integrations delivery surface that imports the unpublished route-gate API
(`appendRouteGate` / `applyRouteGateExtension` / `RouteGateMetadata` from
`@decaf-ts/for-http/server`) is `src/feature-flags/decorators.ts`. That file is the
**separately delivered SAA-2386 feature-flags lane**, not SAA-1741; the harness imports neither
feature-flags nor its decorators. The SAA-1741 integrations commit therefore **excludes**
`src/feature-flags/**`, its tests, and `workdocs/services/feature-flags.md`.

Consequently the SAA-1741 intended snapshot typechecks against the **published**
`@decaf-ts/for-http@1.0.0` (no `src/server/gates.ts`): `tsc --noEmit` on the rev5 intended tree
is exit 0 with registry `for-http@1.0.0`. `for-http 1.0.1` is needed **only** when the
feature-flags/route-gate lane gets its own commit and publish. It is **not** a prerequisite of
the SAA-1741 three-commit delivery.

### 13.2 Release order that SAA-1741 actually requires (dependency-first)

```
@decaf-ts/integrations 1.0.0 -> 1.1.0
  -> @decaf-ts/harness-plugin-sdk 0.3.0
  -> @decaf-ts/harness-creator 0.2.0        (optional; only if distributed standalone)
  -> @decaf-ts/harness 0.1.0                (always last)
```

The closure patch/minor releases in §12.2 are **optional** and only needed if the board chooses
to propagate the normalised ranges. Do not pre-bump a pin to an unpublished version; update it
as each release lands (§12.4). At the time of this re-freeze the board had already published
`decoration 1.0.0`, `logging 1.0.0`, `decorator-validation 1.26.1`, `injectable-decorators
1.23.0`, `as-zod 1.18.0`, `db-decorators 1.0.0`, and `core`/`crypto`/`for-http`/`for-nano`/
`ui-decorators 1.0.0`. Still outstanding (and currently forward-referenced by the working-tree
manifests): `transactional-decorators 1.0.0` (npm latest is `0.15.0`), `integrations 1.1.0`,
`harness-plugin-sdk 0.3.0`, `harness 0.1.0`, and `with-ai 3.0.0` (npm latest is `2.11.0`,
a build-time devDependency of `plugins/creator`). `npm ci` can only be green after those publish
(or after the ranges are held at the published versions); this is publish ordering, not a source
or build defect.

### 13.3 Rev5 integrations surface — the only paths that belong in the SAA-1741 commit

A whitelist derived from the accepted Phase 0–6 ledgers and the rev4 intended surface, minus every
concurrent non-SAA-1741 lane. On the frozen snapshot it is **170 files, +20,544 / −684**
(138 A, 26 M, 6 D). It excludes **130** concurrent paths:

- **SAA-2386 feature-flags lane (34):** `src/feature-flags/**`, `tests/unit/feature-flags*`,
  `workdocs/services/feature-flags.md`.
- **SAA-2933 nest/pino lane (4):** `src/nest/pino/**`, `tests/unit/nest-logger-adapter.test.ts`,
  `tests/integration/nest-logging-wiring.integration.test.ts`.
- **io foreign lane SAA-2851/SAA-2877 (38):** `src/{devops,comms,compression,triggers}/**` and
  the matching tests, including the `src/devops/index.ts` modification.
- **as-graph P1/P2 lane SAA-2545 (54):** `src/{a2a,browser,cache,knowledge}/**`, their tests,
  and `src/redis/**` (`RedisTransport.ts` + the `src/redis/index.ts` edit; SAA-2593/SAA-2545).

`src/index.ts` is a mixed barrel: it carries the SAA-1741 exports (`utils/timeout`, `process`,
`fs`, `jobs`, `pty`, `sandbox`, `mcp`, `lsp`, `web`, `secrets/credentials`) **plus** the as-graph
`export * from "./knowledge";` line. Stage the SAA-1741-only barrel without touching the worktree:

```sh
BLOB=$(git show :src/index.ts | grep -v 'export \* from "./knowledge";' | git hash-object -w --stdin)
git update-index --cacheinfo 100644,$BLOB,src/index.ts
```

### 13.4 Rev5 inventories

- **harness** (`51a6db7`): `git add -A` = full dirty tree (all SAA-1741 Phase 0–6 + SAA-2867
  hardening); the exact count is recorded in the `delivery-commit-package` rev5 on SAA-2942 and
  is re-frozen immediately before the commit.
- **integrations** (`3d5fe2b`): **170 intended** (+20,544 / −684) of the **300** dirty paths;
  the other **130** are the four foreign lanes above.
- **umbrella** (`cb2b3b8`): temp-index commit = exactly **2 gitlinks** (`harness`, `integrations`).
- **upstream:** `harness/upstream/**` clean (0 dirty); 8/8 pins current.
