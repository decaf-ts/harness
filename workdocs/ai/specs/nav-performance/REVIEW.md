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
