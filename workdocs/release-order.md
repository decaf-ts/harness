# decaf-ts release order for the `@decaf-ts/harness` delivery (corrected)

- **Issue:** SAA-2308, parent SAA-1741. Supersedes the verdict in the SAA-2301 version of this document.
- **Pinned revisions:** harness `cf7e064e2352d5708710299d25411dcaa116e2ea` (master, clean at the time of
  analysis); umbrella submodules read at their committed `HEAD` (`for-angular` `471c3796`, `ui-decorators`
  `a950e07`, `integrations` `a5d8f9e`, everything else as listed in §1).
- **Scope:** the `@decaf-ts/*` publish set and dependency-correct order for the harness delivery, plus the
  plugin-code provenance answer. **Nothing was published, pushed, branched, or opened as a PR.** The only
  repository change is this document and the harness manifest pins in §5.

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
  `src/`, `plugins/*`, and `harness-plugin-sdk/` (e.g. `src/plugins/contributions/ContributionRegistry.ts`,
  `plugins/gen-ui/src/shared/models/genui-settings.model.ts`, `harness-plugin-sdk/src/index.ts`). Imported
  symbols include `PLUGIN_API_VERSION`, `@panel`/`@page`/`@flow`/`@theme`/`@locale`, `collectPluginContributions`,
  `definePlugin`/`defineBundle`, `PluginContribution`, `PanelContribution`, `LocaleNamespaceContribution`,
  `ThemeContribution`, `PluginError`.

### 2.2 `@decaf-ts/integrations` — `0.16.6` → `0.17.0`

- Local `master` is **2 commits past `v0.16.6`**, ending at `a5d8f9e "SAA-2210 phase 1: plugin API split"`.
  It adds `src/plugins/harness.ts` (670 lines, the backend-plugin manifest/context/host contract) and
  re-exports it from `src/plugins/index.ts`.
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
package's `decaf.harness.plugin` v2 manifest). They are private, so they get no independent npm release and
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
  name through each `package.json#decaf.harness.plugin` (`apiVersion: 2`, `entry: ./lib/esm/index.js`).
- The harness root manifest does **not** declare any of the six as a dependency. `workspaces` only
  links them in a source checkout; it has no effect on a consumer of the published tarball.
- Discovery (`PluginLoaderService.roots()` / `scanRoot()`): when `plugins.roots` is empty the default
  scan root is `process.cwd()/node_modules`; the install root `~/.decaf-harness/plugins` is always
  added, and configured `plugins.roots` (`PLUGINS__ROOTS__*`) are scanned instead of the cwd default.
  A package is discovered only when it sits directly (or as a scoped child) under one of those roots
  and its `package.json` carries the `decaf.harness.plugin` manifest.
- Consequence: a plain `npm install @decaf-ts/harness` with no other step yields **no discoverable
  server plugin packages**, because none are placed under the consumer's `process.cwd()/node_modules`
  or `~/.decaf-harness/plugins`. The client UI still ships under `dist/client`. The docs already
  prescribe the workaround: `npm run build:plugins` then `PLUGINS__ROOTS__0="$PWD/node_modules"`
  (README and `workdocs/5-HowToUse.md`).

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

**Plugin packages.** The creator packages are **private/unpublished**:

- `@decaf-ts/harness-creator` — lean five creator skills + theme, no `with-ai`
  edge. Unpublished; consumed as a plugin package, not a harness dependency.
- `@decaf-ts/harness-creator-full` — five creator skills + materialized decaf
  subset, `private: true`; the only package with a `@decaf-ts/with-ai` edge
  (`devDependency`). Unpublished.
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
