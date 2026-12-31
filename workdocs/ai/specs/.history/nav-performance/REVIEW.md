# Review: navigation performance (S1 + S2, reduced scope)

- **Verdict:** CHANGES REQUESTED
- **Branch:** `DECAF-895-nav-performance`, diff `cbea049ff..HEAD` (`4432cca57`, `1338d6514`, `fa593795e`, `ba2a244ae`), working tree clean; `stash@{0}` (partial S3) untouched.
- **Scope:** S1 (AC 1-6) and S2 (AC 7-10) only. S3/S4 cut by the owner. No browser validation (owner decision): no Playwright, WebKit, screenshots or private instance.
- **Code changed by reviewer:** none. Evidence written under `evidence/review-head-*` and `evidence/review-scroll-probe.spec.ts` (+ its `tsconfig.review-probe.json`). No commit, no push.

## Refusing findings

### 1. Blocker - AC5/C5 not met: the scroll reset targets the wrong element, so a section change keeps the old scroll offset

**Where:** `src/frontend/src/app/components/settings-menu/settings-menu.component.ts:300-305`
(`SettingsMenuService.scrollTop`), called from `loadMain` at `:343-347`.

**Defect:** `scrollTop()` resets `[data-testid="root-shell-main"]` and `document.scrollingElement`. With S1 one `DcfPageComponent` stays mounted across sections, so the settings page keeps one scroller. That scroller is not either of those elements:

- `DcfPageComponent` renders `<ion-content [fullscreen]="true">` as its root (`node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs:52240`), and Ionic scrolls inside that `ion-content`'s scroll part (`node_modules/@ionic/core/dist/collection/components/content/content.css:158`, `--overflow: auto` on `.scroll-y`).
- `ion-router-outlet` sits inside `div.outlet` (`h-full`, `relative`) inside `main[data-testid="root-shell-main"]` (`src/frontend/src/app/app.component.html:7`, `src/frontend/src/app/app.theme.ts`). The routed page gets `.ion-page` (`position: absolute; inset: 0; contain: layout size style;`, `angular-lib/assets/theme/overrides/ionic.scss:39-51`), so its height equals the shell main height and the settings content never overflows `main`; `main.scrollTop` is always 0 and `document.scrollingElement` is the fixed `body` (`overflow: hidden`).
- The repository's own settings page code already resolves the page scroller the same way: `DcfHarnessSettingsRowsComponent` uses `closest("ion-content")` -> `getScrollElement()` -> shadow `.inner-scroll` (`plugins/core/src/ui/components/settings/rows/rows.component.ts:140-185`, template comment "No box by default: the page scrolls").

**Failure scenario:** open Settings > General, scroll the ion-content down (e.g. 300 px), click Providers. `scrollTop()` zeroes `main` (already 0), the persistent `ion-content` keeps its offset and the Providers section opens scrolled down. Same after leaving Settings and returning to another section (the page instance and its ion-content scroll survive the route reuse). The `#tab` half of AC5 is unaffected; the "content at the top on a section change" half is not delivered.

**Proof at head:** runnable probe `workdocs/ai/specs/nav-performance/evidence/review-scroll-probe.spec.ts` mounts the rendered chain (`main[data-testid="root-shell-main"] > div.outlet > ngx-decaf-page.ion-page > ion-content`, the scroller exposing `getScrollElement()` as Ionic does), sets the page scroller to 300, fires a `/settings/general` -> `/settings/providers` navigation and asserts the page scroller is reset:

```
NO_COLOR=1 npx ng test harness-client --watch=false \
  --ts-config=../../workdocs/ai/specs/nav-performance/evidence/tsconfig.review-probe.json \
  --include='../../../workdocs/ai/specs/nav-performance/evidence/review-scroll-probe.spec.ts'
× review probe: settings scroll scroller > puts a section change at the top of the page ion-content scroller
  → expected 300 to be +0 // Object.is equality
Test Files  1 failed (1)
     Tests  1 failed (1)
```

**Required output:** the page scroller (`ion-content` scroll element) `scrollTop` is `0` after the section change. Static corroboration saved in `evidence/review-head-scroll-static.txt`.

**Fix direction (for the implementer):** reset the page's `ion-content` scroll element (owner of the content: `MainComponent` / the page, or resolve `closest("ion-content")` + `getScrollElement()` / `.inner-scroll` as the rows component does), not the shell `<main>`. Keep the `#tab` rule (no reset on same-section hash change).

### 2. Major - C5 proof is tautological and hides finding 1

**Where:** `src/frontend/src/app/pages/settings/settings-route.spec.ts:220-246` (`scroll on section and on tab`).

**Defect:** the test creates a bare `div[data-testid="root-shell-main"]`, sets its `scrollTop`, and asserts the implementation's own selector is zeroed. It never renders `DcfPageComponent`/`ion-content` and never touches the scroller the real settings page uses, so it passes at head (`146 passed`) while the probe above fails (300 stays). It tests the implementation's selector, not AC5's behavior ("content at the top"), giving false confidence on changed logic.

**Proof at head:** the test passes in the route suite (`evidence/review-head-gates.txt`: "frontend route/menu/main/slots: 146 passed") and the same navigation fails the probe (`expected 300 to be +0`). Required output: a spec that fails if the real settings scroller keeps its offset on a section change (same check as the probe) and passes once the fix targets `ion-content`.

## Notes (non-refusing)

- **S1 route/guards/back/bare address/remote/PageSlotsService/state kept across sections checked:**
  - Guards: `AppRoutes` has no guard on `settings` at the base or at head; no guard was dropped or bypassed. URLs are unchanged (`/settings`, `/settings/:plugin`), so `device-routes.ts` policy and the remote/local page entries are unaffected.
  - Children `""`/`:plugin` get the library default page loader (`angular-lib/.../decaf-ts-for-angular.mjs` `transformRoute`), which is never instantiated because `DcfPageComponent` has no `<router-outlet>`; the parent `loadComponent` keeps the page mounted (matches `evidence/route-prototype.md` and C1/C2).
  - `PageSlotsService.activeModelName` walks from root to the deepest snapshot and takes the last `modelName` met: the parent `settings` route still carries `resolve.modelName = SettingsPage`, the children carry no `modelName`, so the model lookup is unchanged.
  - Bare `/settings`, unknown key, `/settings/providers#usage` redirect, back/forward and menu slot across sections verified by `settings-route.spec.ts` and direct read of `syncMain`/`syncMenu`.
  - Unsaved form/effects that depended on a new page per section: `clearPages()` clears `MAIN_PROPS` (includes `refreshed`, `toggled`, `model`, `component`, `plugin`, ...); `MainComponent`'s effects recompute `state.on`/`state.switch` and reset `lastRefresh`/`serverErrorField`/`handler` on model/section change; `SectionHandler`/`DcfHarnessSettingsSaveQueueService` already assumed a page can survive a section change (`showRefusal`/`finishSave`/`publishToggle` guard by `resolvedSection()`/model identity). No regression found there.
- **S2 parallel reads independence checked:**
  - `plugins/workspaces/src/ui/helpers/settings-section.ts`: four reads start before any await; each fallback unchanged; `workspaceSettings` still rejects.
  - `SettingsMenuService.loadSection`: a plugin section still awaits `pluginStatuses()` before `entry.load` and stays unread while off; sections without `plugin` start `load` before/without statuses; `switches` sections start `load` in parallel and still resolve their status before publishing; `pluginStatuses()` is shared in flight (`notices.service.ts:247`) and also driven by the app initializer, so skipping it for plain sections loses no status read.
  - `RemoteService.state`: `devices.views`, `pinEnabled`, `tunnelTokenSaved`, `downloadView(settings)`, `pinTurnedOff`, `installViewNow` are independent reads/writes on distinct owners; `sweepFor(settings)` stays after them and the response body is unchanged. `RunnerService.snapshot`: `statuses`, `settings`, `loadInventory` independent; `organizationId` comes only from options; `loadInventory` catches internally. `CliProfiles.list`: `host.row` (read, returns defaults on 404) and `rows` (select on `CliProfile`) independent; statuses still started afterwards.
- **New specs vs base:** C1/C2 (`settings-route.spec` route shape and one page), C7/C8 (`settings-section.spec` deferred reads), C9 (`settings-menu.component.spec` plain section starts `load` without `pluginStatuses`), C10 (`parallel-reads.test.ts` start-order assertions) would fail at the base (base has the two routes, sequential awaits and unconditional `pluginStatuses()`); C3/C4/C6 are behavior checks that hold at both the base and head. C5 would fail at the base only by tautology (it asserts the new helper's selector).
- **Sensitive data:** none in the diff, `REPORT.md`, `evidence/` or the spec files. `tests/unit/server/parallel-reads.test.ts:137,144` uses `a@example.com`, a reserved-domain placeholder email in a unit fixture (no `workdocs/ai/project/secret-allowlist.md` exists yet; the owner may list it if strict). Not a credential or real PII.
- **AI attribution:** `git log cbea049ff..HEAD` bodies contain no `Co-Authored-By` / "Generated with" / tool byline.
- **Spec drift:** `plan.md` gained only the owner-authorized `**Scope cut (owner, 2026-12-30)**` line (S3/S4 dropped per the task authorization); no criterion, check, proof or Approved line changed. `checks.md`, `REPORT.md` planner sections and `evidence/` files were not changed after their first commit.
- **Cut-slice proofs:** C11-C38 proofs name tests/files not built (S3/S4 cut): `read-cache.test.ts`, `settings-updates.test.ts`, `cli.service.spec.ts`, `src/app/start/`, splash specs; not counted as failures. `C25` line in `checks.md` points to a missing `cli.service.spec.ts`; record only.
- **REPORT regression test:** `tests/unit/plugins/core/connection.test.ts` and `tests/integration/server/updates.test.ts` exist and pass at head (56 passed, 5 skipped); not a bug fix, so no pre-fix failing run is expected. `updates.test.ts` carries the C39 proofs (`C05`/`C33`) and passes at head.

## Gates run at head `ba2a244ae`

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, 0 errors |
| `npx eslint plugins/core/src plugins/workspaces/src plugins/providers/src plugins/open-in-app/src plugins/remote/src src/frontend/src/app src/backend src/shared` | exit 0, 0 errors, 41 warnings (same as baseline) |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/pages/settings/*.spec.ts' 'src/app/components/settings-menu/*.spec.ts' 'src/app/components/main/*.spec.ts' 'src/app/services/page-slots*.spec.ts'` | 5 files, 146 passed |
| `NO_COLOR=1 npm run test:frontend -- '../../../plugins/workspaces/src/ui/helpers/settings-section.spec.ts'` | 1 file, 2 passed |
| `npx vitest run tests/unit/server/parallel-reads.test.ts tests/unit/server/runner-service.test.ts` | 2 files, 16 passed |
| `npx vitest run tests/unit/plugins/core/connection.test.ts tests/integration/server/updates.test.ts` | 2 files, 56 passed, 5 skipped |
| `npx vitest run tests/unit/structure/plugin-structure.test.ts settings-layouts.test.ts persistent-connections.test.ts import-boundaries.test.ts remote-policy.test.ts` | 5 files, 158 passed (C40) |
| `evidence/review-scroll-probe.spec.ts` (review probe) | 1 failed: `expected 300 to be +0` |

Summary saved in `evidence/review-head-gates.txt`.

## Code index

`codegraph explore "SettingsMenuService scrollTop loadSection"` -> `SettingsMenuService` (148) with 4 callers (`settings-menu-top.component.ts`; specs `settings-menu-top.component.spec.ts`, `settings-menu.component.spec.ts`, `settings-route.spec.ts`), `loadSection` (406) 5 callers inside `settings-menu.component.ts`, `scrollTop` (300) 1 caller (`loadMain`); no other caller of `scrollTop` exists, and the only caller chain is inside the settings service.

## Documented symbols

- No doc fixes applied (no commit). `SettingsMenuService.scrollTop` and `loadSection` JSDoc were checked; the `scrollTop` description ("Puts the settings content at its top when the section changes") is the intended behaviour the fix must make true (finding 1), so it stays with the finding.

## Tokens

- reviewer: not available

CHANGES REQUESTED

STATUS: DONE

## Re-review 1

- **Verdict:** CHANGES REQUESTED
- **Range:** `ba2a244ae..HEAD` (`82a304f99`, tree clean apart from this review's new evidence files). No source edit, no commit.
- **Scope:** the two findings above only.

### Refusing finding

#### 1. Blocker (still) - the scroll reset misses the cached Settings page when returning from another route

**Where:** `src/frontend/src/app/components/settings-menu/settings-menu.component.ts:303-307`
(`SettingsMenuService.scrollTop`), selector `[data-testid="root-shell-main"] .ion-page:not(.ion-page-hidden) ion-content`.

**Defect:** the `:not(.ion-page-hidden)` filter excludes the Settings page with any cached page (it is hidden by Ionic, `node_modules/@ionic/angular/dist/common/directives/navigation/stack-controller.js:337`, and `syncMain` clears `lastSection` on the other route). On return to `/settings/<other>`, the reset runs at `NavigationEnd`, but the cached page's `ion-page-hidden` is still applied at that moment:

- Angular emits `NavigationEnd` synchronously right after `ActivateRoutes.activate()` (`node_modules/@angular/router/fesm2022/_router-chunk.mjs:3903-3909`), so the service runs before Ionic's transition.
- Ionic removes `ion-page-hidden` (`setPageHidden(enteringEl, false)`) inside `beforeTransition`, which runs in `writeTask` (`node_modules/@ionic/core/dist/collection/utils/transition/index.js:22,58`), after `NavigationEnd`.
- At that moment the outgoing page (e.g. Home, itself a `DcfPageComponent` with `ion-content`, `src/frontend/src/app/pages/home/HomePage.ts`) is the one `.ion-page:not(.ion-page-hidden)`, so the selector resets the wrong page's scroller (or matches nothing when the outgoing page has no `ion-content`); the Settings scroller keeps its offset. This was the second half of finding 1's failure scenario ("Same after leaving Settings and returning to another section").

**Proof at head (`82a304f99`):** `evidence/rereview-cached-page-probe.spec.ts` mounts `main[data-testid="root-shell-main"] > div.outlet > ngx-decaf-page.ion-page.ion-page-hidden > ion-content` (cached Settings, scroller at 300) followed by `ngx-decaf-page.ion-page > ion-content` (active Home, scroller at 50), injects the service on `/` and fires `NavigationEnd` for `/settings/providers`:

```
cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false \
  --ts-config=../../workdocs/ai/specs/nav-performance/evidence/tsconfig.rereview-probe.json \
  --include='../../../workdocs/ai/specs/nav-performance/evidence/rereview-cached-page-probe.spec.ts'
× rereview probe: cached settings page hidden at NavigationEnd > resets the cached settings scroller when returning to another section
  → expected 300 to be +0 // Object.is equality
Test Files  1 failed (1)
     Tests  1 failed (1)
```

**Required output:** the Settings page's `ion-content` scroll element is `0` after returning from another route (e.g. Home) to a different Settings section, including when the page is still `.ion-page-hidden` at `NavigationEnd`. Fix direction: reset the Settings page's own scroller instead of the generic active `.ion-page` (for example in the Settings page once Ionic shows it / after the transition, `ionViewDidEnter`, or deferred past Ionic's write task), and keep the `#tab` rule.

### Checked and passing

- **Active Settings page:** `evidence/review-scroll-probe.spec.ts` passed at head (1 passed) and failed at `ba2a244ae` (`expected 300 to be +0`), so the active-page section-change reset and the async `getScrollElement()` path work; the old implementation never touched the `ion-content` scroller, so the new route spec fails without the fix by construction.
- **`#tab` rule:** `if (key !== this.lastSection)` unchanged; `settings-route.spec.ts` asserts the offset stays 200 on `#theme`.
- **Gates at head:** `npm run test:frontend -- 'src/app/pages/settings/*.spec.ts' 'src/app/components/settings-menu/*.spec.ts'` -> 3 files, 31 passed; `npx tsc -p tsconfig.json --noEmit` -> exit 0; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> exit 0; `npx eslint src/frontend/src/app/components/settings-menu/settings-menu.component.ts` -> exit 0.
- **Finding 2 (Major, tautological C5 spec):** addressed for the in-Settings case — the spec now mounts the rendered chain and asserts the `getScrollElement()` element; add a case for the cached return above.
- **Sensitive data:** none in `ba2a244ae..HEAD` (new probe files carry none).
- **AI attribution:** commit body empty.
- **Documented symbols:** none changed by this re-review; `SettingsMenuService.scrollTop` doc comment unchanged.
- **Tokens:** reviewer: not available

CHANGES REQUESTED

STATUS: REREVIEWED

## Re-review 2

- **Verdict:** APPROVED
- **Range:** `82a304f99..HEAD` (`00f78c4d8`), working tree clean (apart from this review edit). No source edit, no commit, no browser validation.
- **Scope:** Re-review 1 finding 1 only: the reset acts on the Settings page's own `ion-content`, also when cached and hidden, keeps the `#tab` rule, and the specs fail without it.

### Verified

- **Settings page's own scroller, cached and hidden:** `SettingsMenuService.scrollTop` (`src/frontend/src/app/components/settings-menu/settings-menu.component.ts:300-311`) now queries every `[data-testid="root-shell-main"] .ion-page ion-content` (no `:not(.ion-page-hidden)` filter) and resets the `ion-content` that hosts `app-main` (`resetContentScroll`, `:313-328`). In the real tree that chain is the Settings page: `MainComponent` selector is `app-main` (`main.component.ts:128`) and it is the `main` slot of `SettingsPage` (`SettingsPage.ts:36`), rendered inside `DcfPageComponent`'s `<ion-content>` (`decaf-ts-for-angular.mjs:52240` template) of the routed `.ion-page` (Ionic `stack-controller.js:278,337`). Only the Settings page renders `app-main`, so cached Home keeps its scroll.
- **`#tab` rule:** `if (key !== this.lastSection)` in `loadMain` unchanged (`:367-370`); the existing hash case still passes.
- **Specs fail without the fix:** the new case in `settings-route.spec.ts:263-307` mounts the cached hidden Settings page hosting `app-main` (scroller 300) plus the active Home page (50); at `82a304f99` the old selector matched only the active `.ion-page:not(.ion-page-hidden)` (Home), zeroing 50 and leaving 300, so both assertions fail. The Re-review 1 probe failed at `82a304f99` (`expected 300 to be +0`) and passes at head (run below).
- **Real behaviour check:** leaving Settings clears `lastSection` and returns before `scrollTop` (`syncMain`); returning to another section resets the hidden cached Settings `ion-content`; returning to the same section resets it too (`lastSection` is `null`); a `#tab` change inside the section does not reset. No defect found.

### Gates run at head `00f78c4d8`

| Gate | Result |
| --- | --- |
| `NO_COLOR=1 npm run test:frontend -- 'src/app/pages/settings/*.spec.ts' 'src/app/components/settings-menu/*.spec.ts'` | 3 files, 32 passed |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, 0 errors |
| `evidence/review-scroll-probe.spec.ts` (run from `src/frontend`) | 1 passed |
| `evidence/rereview-cached-page-probe.spec.ts` (run from `src/frontend`) | 1 passed |

### Code index

`codegraph explore "SettingsMenuService scrollTop resetContentScroll"` -> `scrollTop` (`settings-menu.component.ts:300`) 1 caller (`loadMain`), `resetContentScroll` (`:314`) 1 caller (`scrollTop`), `SettingsMenuService` 4 callers (`settings-menu-top.component.ts` + specs); no caller outside the service.

### Notes (non-refusing)

- The fallback resets every `.ion-page ion-content` in the outlet when no page hosts `app-main` (bare probe DOM); in the product the Settings page hosts `app-main`, so cached Home/other pages keep their scroll. The Re-review 1 probe has no `app-main` and passes via the fallback; the route spec asserts the cached hidden Settings scroller is reset while Home stays at 50.
- **Sensitive data:** none in `82a304f99..HEAD` (source, specs, evidence, `REPORT.md`, `REVIEW.md`).
- **AI attribution:** commit body is the single subject line; no byline.
- **Documented symbols:** `SettingsMenuService.scrollTop` comment updated (hidden class not a filter, `app-main` marker, fallback); `resetContentScroll` has a one-line JSDoc; README/skill unchanged (private helper, no public contract change).
- **Tokens:** reviewer: not available

APPROVED

STATUS: REREVIEWED2

## Review: cache, warm and splash

- **Verdict:** CHANGES REQUESTED
- **Range:** `662a81ee0..HEAD` (`9fad6aaa6`, `829836740`, `538acf150`, `b3107bc34`) plus the doc-fix commit of this review. Working tree clean at start (apart from this review's evidence files).
- **Scope:** the light design of S3/S4 (read cache, warm start, splash, desktop `page_ready`) as defined in the task page and `plan.md`'s "Light design" paragraph. No browser validation of any kind (owner decision): no Playwright, WebKit, screenshots, private instance or `smoke-linux.sh`. Proof comes from tests, typecheck, lint, `cargo test` and code reading.
- **Code changed by reviewer:** one doc comment (`src/frontend/src/app/services/harness-api.client.ts:1955-1962`), committed alone as `DECAF-895 docs(harness-api): update pluginStatuses doc for held reads`. Evidence written under `evidence/` (`status3-gates.txt` and three probe files).

### Refusing findings

#### 1. Blocker - a disabled plugin's warm reads run at start (AC 32, C33)

**Where:** `src/frontend/src/app/start/start.service.ts:88-96` (`warm()` reads `activePluginWarmers()` once at the first `NavigationEnd`); `plugins/core/src/ui/plugin/provide.ts:47-69` (the effect registers a warmer for every plugin whose `isPluginActive` is true); `plugins/core/src/ui/plugin/plugin-activity.ts:52-57` (`isPluginActive` returns true while the statuses are unread, `active === null`).

**Defect:** on a page start the plugin statuses come from `GET /plugins` and are not read yet when the first route ends; while `active === null` every plugin counts as active, so `provideHarnessPlugins` has already registered warmers (and run `start()`) for all plugins, including the ones the server has off. `DcfHarnessStartService.warm()` does not wait for the statuses before calling the warmers, and runs once; when `/plugins` later says a plugin is off, its warmer is cleared but its warm reads (workspace settings, provider default, CLI list and status, open-in-app applications) have already been requested and - being foreground for all but CLI/open-in-app - hold the splash until they settle or the 3000 ms limit. `warm.ts:4-6` and `references/updates.md` ("A plugin that is off runs none") state the opposite. The C33 spec (`src/app/start/start.service.spec.ts:123-132`) sets `setActivePlugins([])` before `TestBed.tick()` and so never exercises the real order (statuses unread at the first route).

**Failure scenario:** open `/settings/general` directly (or reload with chunks cached) while `/plugins` is still in flight: the first `NavigationEnd` ends before the statuses answer; with the `providers` (or `open-in-app`, `workspaces`, `cli`) plugin off, its warm reads are sent and its foreground read holds the splash.

**Proof at head:** `evidence/review-off-plugin-warm-probe.spec.ts` (statuses `null` at the tick and at the first route, then `setActivePlugins([])`):

```
cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false \
  --ts-config=../../workdocs/ai/specs/nav-performance/evidence/tsconfig.review-off-plugin-probe.json \
  --include='../../../workdocs/ai/specs/nav-performance/evidence/review-off-plugin-warm-probe.spec.ts'
× review probe: off plugin at first route > a plugin the server reports as off warms nothing even when the first route ends first
  AssertionError: expected "vi.fn()" to not be called
  Number of calls: 1
Test Files  1 failed (1)
     Tests  1 failed (1)
```

**Required output:** `load` not called (0 calls) for a plugin the server reports as off. Fix direction: wait for the plugin statuses (`DcfHarnessNoticesService.ready` / `pluginStatuses()`) before collecting `activePluginWarmers()` (inside the existing 3000 ms limit), or trigger the warm once when the first status list is applied, still bounded by the page and shell limits; add a spec with the statuses read after the first route.

#### 2. Blocker - a provider write clears the stored default on the server and the held `ProviderDefault` is not dropped (AC 19, light design "own save or action")

**Where:** `plugins/providers/src/ui/transport/providers.client.ts:61-71` (`create`, `update`, `remove` never call `reads.drop`) vs `:114-120` (`setDefault` drops in `finally`). Server: `plugins/providers/src/backend/services/ProvidersService.ts:1057-1059` (`removeNow` calls `applyDefaultSelection(undefined)` when the removed provider was the default) and `:1009`/`:1704-1712` (`update` -> `alignDefaultSelection` clears the default when the default model is no longer offered, e.g. provider disabled or model removed).

**Defect:** deleting or editing the default provider changes `GET /providers/default` on the server, but the page's own write never drops `READ_ITEM.ProviderDefault`. The cached default keeps the removed provider/model until reload: Workspace settings (`plugins/workspaces/src/ui/helpers/settings-section.ts:58-60`), the agents screen (`plugins/agents/src/ui/services/agents.service.ts:229`), the workspace composer/service (`plugins/workspaces/src/ui/services/workspace.service.ts:623`) and the warm read all keep showing a default the server no longer has; a later `getDefault()` makes 0 requests. This is the "own write without drop" case the light design requires to drop ("A value is dropped on the page's own save or action (also a failed one)").

**Proof at head:** `evidence/review-provider-default-probe.spec.ts` (a fake server that clears `/providers/default` on `DELETE /providers/p` and on `PUT /providers/p`, as `ProvidersService` does):

```
cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false \
  --ts-config=../../workdocs/ai/specs/nav-performance/evidence/tsconfig.review-provider-default-probe.json \
  --include='../../../workdocs/ai/specs/nav-performance/evidence/review-provider-default-probe.spec.ts'
× review probe: provider writes drop the held default > a removed default provider is not shown again from the cache
  AssertionError: expected { provider: 'p', model: 'm' } to be undefined
× review probe: provider writes drop the held default > an updated provider that clears the default is not shown again from the cache
  AssertionError: expected { provider: 'p', model: 'm' } to be undefined
Test Files  1 failed (1)
     Tests  2 failed (2)
```

**Required output:** `getDefault()` asks the server again (returns `undefined`) after the own `remove`/`update`. Fix direction: wrap `create`/`update`/`remove` (and any write that can clear the default) in `try/finally { reads?.drop(READ_ITEM.ProviderDefault) }`, or drop in the one owner of provider writes; add the two cases to `tests/unit/plugins/core/read-cache.test.ts`.

### Notes (non-refusing)

- **Clients of held routes that still ask the network themselves (bypass of the cache owner):** `plugins/files/src/ui/transport/workspace.client.ts:365-371` (`apps()` -> `GET /open-in-app/apps`, called from `plugins/files/src/ui/components/tab/tab.component.ts:1424`) and `plugins/voice/src/ui/components/panel/panel.component.ts:184` (`GET /plugins`) do not go through `HARNESS_READS`. No wrong value follows (they get fresh data); the cost is one more request and, for the files tab, no benefit from the held `OpenInApp`. The project rule on a caller that bypasses the owner of the decision is the owner's call; no run proof of a defect, recorded here.
- **`ApprovalPin` bypasses and does not drop:** `plugins/workspaces/src/ui/components/approval-pin/approval-pin.component.ts:117` reads `GET /workspace-settings` with `HttpClient` and `:132` writes `PUT /workspace-settings { approvalPinLength }` without dropping the held `WorkspaceSettings` (the field is part of `WorkspaceSettingsValues`, `plugins/workspaces/src/shared/settings.ts:35-46`). The stale `approvalPinLength` is not drawn from the cached read today (`WORKSPACE_GROUP_FIELDS` and `ARCHIVED_SETTINGS_FIELDS` exclude it; the component reads `${base}` itself), so no visible failure yet; own write to a held item without a drop.
- **A refused answer kept as `undefined`:** `plugins/open-in-app/src/ui/transport/open-in-app.client.ts:66-77` returns `undefined` on a non-ok response (its declared contract) and the read cache now keeps that `undefined` key; a transient 500 (or a 404 while the plugin is off) holds "no apps" until a drop (launch, plugin toggle) or reload. AC 15's "a failed read is not kept" holds for rejecting reads only.
- **Limited remote device:** no remote filtering in the light delivery (C23 is among the checks dropped by the light design). A remote page keeps GeneralSettings/WorkspaceSettings/ProviderDefault/Cli/OpenInApp after the access flips `full` -> `limited`; the choice changes outside this page, which the owner's staleness rule accepts until reload. `/providers` and `/ai/providers` are neither cached nor warmed; conversation, files, git, terminal and secrets are not held anywhere in the diff.
- **Light-design scope:** C20-C24 and C34 are dropped by the light design; the Playwright splash proofs (C27/C31/C35/C38) and the smoke `check_page_ready` (C37) were not run (owner decision, no browser). `checks.md` still names the dropped proofs; the plan's light design paragraph records the cut.
- **Warm read at the first route on the desktop:** `sendPageReady()` runs from `end()` (promise continuation or the 3000/10000 ms timers), no animation frame or timer dependency; the shell shows the window at 10 s at most (`desktop/src-tauri/src/app.rs:1795-1802`); a hidden start stays hidden (`page_ready_rules`). `open_main_window:1218-1222` still shows an existing `main` window directly (pre-existing branch, reached only if the window already exists, which `begin_pipeline(true)` avoids by destroying it).
- **Read cache checked:** in-flight sharing, copies on store and on return, failed read not kept, late answer after a drop not kept, token change drops all names, one root `HARNESS_READS` shared by `HARNESS_UPDATES.read/drop`, CLI Refresh (`cli.service.ts:153-157`) and heading handler (`heading.handler.ts:20`), plugin toggles drop `Plugins` and the plugin's items (`notices.service.ts:321-350`).
- **Sensitive data:** none in the diff, `REPORT.md`, `REVIEW.md`, `plan.md`, `checks.md` or `evidence/`.
- **AI attribution:** none in the four commits or the doc-fix commit.

### Gates run at head

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 0, 0 errors |
| `npx eslint` on the touched source files | exit 0, 0 errors, 12 pre-existing `no-explicit-any` warnings |
| `npx vitest run tests/unit/plugins/core/read-cache.test.ts tests/unit/plugins/core/connection.test.ts` | 2 files, 19 passed |
| `npx vitest run` on the five structure tests | 5 files, 158 passed (C40) |
| `NO_COLOR=1 npm run test:frontend` on start, plugin, notices, open-in-app client, cli service, settings-section specs | 10 files, 59 passed |
| `NO_COLOR=1 npm run test:frontend` on browser feed/install-flow, git worktrees, open-in-app button, providers provide/models, workspaces projects and workspace service specs | 8 files, 94 passed |
| `cargo test --manifest-path desktop/src-tauri/Cargo.toml` | 67 passed (3 suites), `page_ready_rules... ok` |
| `evidence/review-off-plugin-warm-probe.spec.ts` | 1 failed: `Number of calls: 1` |
| `evidence/review-provider-default-probe.spec.ts` | 2 failed: `expected { provider: 'p', model: 'm' } to be undefined` |

Summary saved in `evidence/status3-gates.txt`. C39 proofs (`connection.test.ts`, `updates.test.ts`) were not rerun beyond `connection.test.ts`; the server was not changed by this delivery.

### Code index

`codegraph explore "ReadCache HARNESS_READS activePluginWarmers setPluginWarmer DcfHarnessStartService ProvidersClient getDefault setDefault remove update"` -> `ProvidersTransport.{getDefault,setDefault,remove,update}` dispatch to `ProvidersClient` (`providers.client.ts:65,69,94,114`); `ProvidersController` routes `GET/PUT /providers/default` and `PUT/DELETE /providers/:id` to `ProvidersService.setDefault/update/remove`; `PROVIDERS_TRANSPORT` and `providersOf` instantiate `ProvidersClient` (both with `reads`); `DcfHarnessStartService.warm` calls `activePluginWarmers`; `setDefault`/`getDefault` callers and the read-cache tests listed. The codegraph index predates the running engine (v1.6.2 vs v1.6.7); results were checked against the files.

### Documented symbols

- DOC FIXED: `src/frontend/src/app/services/harness-api.client.ts:1955-1962` - `pluginStatuses()` still said the cache "only spans the in-flight request ... clears as soon as it settles"; it now states the answer is held by `READ_ITEM.Plugins` until a toggle, resync or reload drops it. Committed alone (`DECAF-895 docs(harness-api): update pluginStatuses doc for held reads`); `eslint` (0 errors) and `tsc` (app program) rerun green.
- `plugins/core/src/ui/plugin/warm.ts:4-6` still claims a plugin that is off runs none of its reads; kept with finding 1 (the fix must make it true).
- New public symbols carry doc comments: `ReadCache`, `HarnessReads`, `READ_ITEM`, `WarmRead`, `HarnessPlugin.warm`, `HARNESS_READS`, `DcfHarnessStartService`, `removeSplash`, `sendPageReady`, `page_ready`, `page_ready_rules`, `should_show_page`.

### Tokens

- reviewer: not available

CHANGES REQUESTED

STATUS3: DONE

## Re-review: fix round 1

- **Verdict:** APPROVED
- **Range:** `df285289c..HEAD` (`7a237f280`, `e01b88c99`); working tree clean apart from this edit. No code change, no push, no browser validation (owner decision), no `npm install`.
- **Scope:** the two blockers and the two fixed notes of "Review: cache, warm and splash", and whether the fix breaks anything (splash limits above all).

### Refusing findings

None.

### Verified

- **Blocker 1 (off plugin warmed at start) closed.** `DcfHarnessStartService.warm` (`src/frontend/src/app/start/start.service.ts:98-111`) starts the 3000 ms limit at the first route, then waits for `DcfHarnessNoticesService.ready` (resolves on the first status read, also when it fails: `notices.service.ts:193-196`) when `activePluginsKnown()` is false, and `runWarm` returns once `ended`; `activePluginWarmers` (`plugins/core/src/ui/plugin/warm.ts:50-52`) leaves out any id the last status list reports as off (`isPluginActive`), and `activePluginsKnown` (`plugin-activity.ts:60-62`) is `active() !== null`. A status read failure leaves the list unknown, which counts every plugin as active by the existing convention and is bounded by the same 3000 ms limit. Limits unchanged: `START_WARM_LIMIT_MS` 3000 (timer cleared in `end()`), `START_FAILSAFE_MS` 10000, `end()` idempotent, `sendPageReady` still from `end()`.
- **Blocker 2 (provider writes keep the held default) closed.** `ProvidersClient.create`/`update`/`remove` (`plugins/providers/src/ui/transport/providers.client.ts:68-105`) drop `READ_ITEM.ProviderDefault` in `finally`, also on refusal; `setDefault` unchanged; `test`/`testModel`/`models` write nothing to the default. Only `setDefault`/`create`/`update`/`remove` reach `PUT/POST/DELETE` on providers.
- **Note "ApprovalPin" closed.** `saveLength` drops `READ_ITEM.WorkspaceSettings` in `finally` (`approval-pin.component.ts:141-144`); spec covers success and a 500.
- **Note "refused answer kept" closed.** `OpenInAppClient.apps` throws the internal `REFUSED` symbol from the cached load on a non-ok answer (`open-in-app.client.ts:71-89`), so `ReadCache` (which only stores resolved values) does not hold it; `apps()` maps it back to `undefined` and rethrows other errors. With no `reads`, the same path applies.
- **Specs fail without the fix (static check; not re-run at `df285289c`, read-only on code).** Each new assertion depends on code added by this diff: the `drop` in `finally` (read-cache provider cases, approval-pin spec), the `REFUSED` throw (open-in-app case: without it the first `undefined` is held and `fetchImpl` is called 2 times, not 3), and the status wait/filter (start specs: the old `warm()` ran `activePluginWarmers()` synchronously). The prior review's probes failed at the previous head with the corresponding outputs (`Number of calls: 1`; `expected { provider: 'p', model: 'm' } to be undefined`).
- **Sensitive data:** none in `df285289c..HEAD` (source, specs, `REPORT.md` new section, `evidence/status3-gates.txt`).
- **AI attribution:** commits carry the subject line only, empty body.
- **Documented symbols:** `activePluginsKnown`, `warm.ts` summary and `activePluginWarmers`, `DcfHarnessStartService` module summary, `warm` and `runWarm`, `ProvidersClient.create`/`update`/`remove`, `OpenInAppClient.apps`, `saveLength` all carry JSDoc that matches the new behaviour. No doc fix needed.

### Gates run at head `e01b88c99`

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0, 0 errors |
| `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 0, 0 errors |
| `npx eslint` on the 10 touched source/spec files | exit 0, 0 errors |
| `npx vitest run tests/unit/plugins/core/read-cache.test.ts tests/unit/plugins/core/connection.test.ts` | 2 files, 24 passed |
| `NO_COLOR=1 npm run test:frontend -- start, approval-pin, open-in-app transport, plugin specs` | 8 files, 44 passed |
| `NO_COLOR=1 npm run test:frontend -- start, notices, settings-section, providers provide/models, open-in-app button, settings pages, settings-menu` | 9 files, 76 passed |
| `NO_COLOR=1 npm run test:frontend -- browser feed/install-flow, git worktrees, workspaces projects/workspace.service` | 5 files, 82 passed |
| `npx vitest run` on plugin-structure, settings-layouts, persistent-connections, import-boundaries, remote-policy | 5 files, 158 passed |
| `npx vitest run` on chat-split, terminal-plugin-structure, ui-skill | 3 files, 4 failed (the pre-existing baseline failures) |

### Code index

`codegraph explore "activePluginWarmers activePluginsKnown DcfHarnessStartService warm runWarm ProvidersClient create update remove OpenInAppClient apps setPluginWarmer"` -> `warm` -> `runWarm` -> `activePluginWarmers` -> `isPluginActive`; `ProvidersTransport.{create,update,remove}` dispatch only to `ProvidersClient`; `DcfHarnessStartService` is referenced only from `app.config.ts` and its spec; `OpenInAppTransport.apps` dispatches only to `OpenInAppClient.apps`. No other caller is affected.

### Tokens

- reviewer: not available

APPROVED

STATUS5: DONE
