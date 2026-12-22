# Browser backend — flow report

**Base commit:** 97e8125 (branch `spec/terminal-plugin-owned-ui`, shared with the terminal task)

First written at `c8730ab`, amended 2026-12-18 at `4204e5e`, rebased and amended 2026-12-21 at `97e8125`.

## Playbook

feature

## Route

spec — a feature with a public HTTP/SSE + tool contract touching far more than 10 files
(`plugins/browser/src/backend/**`, tests, docs, `PARITY.md`). Spec-lean schema, `plan.md` +
`checks.md`, validators exit 0.

## Decision

Chosen shape: **P2 — driver seam at Chromium's boundary with a `playwright-core` adapter**
(`browser/driver.ts` structural browser/page/CDP-session faces + `browser/playwright-driver.ts`,
`"playwright-core": "1.65.0"` declared in `plugins/browser/package.json`).

Judged against the rubric (right boundary, blast radius, testability, smallest diff) on the
three proposals in `evidence/PROPOSALS.md`:

- **Right boundary**: the seam sits where the backend calls Chromium (`launch`, page/tab
  creation, CDP session), mirroring the structural faces already faked in dsh `screencast.ts`;
  DOM algorithms and shared contracts stay untouched.
- **Blast radius**: roughly 5–7 retyped ported files plus the two driver files; DOM pipeline
  (`10.9k` lines), shared contracts and client UI untouched.
- **Testability**: a fake driver can be injected with no module mocking, matching dsh's
  structural-face pattern; P1's `puppeteer-core` would require module mocking (or the same seam
  added anyway).
- **Dependency availability**: `playwright-core@1.65.0` already resolves from root
  `node_modules` (installed through `@playwright/test`), so the implementer can build and test
  without an install, which implementer dispatches forbid. P1 needs a new package installed.
- **Port fidelity vs cost**: P1 has the smallest diff and highest fidelity but is blocked on
  install; P3 (raw CDP pipe) needs a new transport/target/page layer and carries the highest
  regression risk. P2 keeps the CDP/DOM port close to verbatim behind a contained adapter.

`DECISION FLAGGED FOR REVIEW: P2 (driver seam + playwright-core adapter) vs P1 (puppeteer-core port) — close call on port fidelity and diff size; P2 avoids the forbidden dependency install and gives fake-driver testability, at the cost of retyping 5–7 files and verifying Playwright page/CDP semantics.`

`DECISION FLAGGED FOR REVIEW: Chrome download installer, dsh context surface rewrite and browser_recall facts records dropped vs porting them in full — no client route/UI calls the installer, the decaf agent loop has no replaceable surface API, and dsh has no caller for recordBrowserFacts outside tests; all recorded in plan.md Out of scope and evidence/DSH-MAP.md §3.` **Withdrawn for the Chrome installer on 2026-12-18: the owner's override put the in-app installer in scope (see the amendment below); the context surface rewrite and recall facts drop remain.**

`DECISION FLAGGED FOR REVIEW: scoped lint gate npx eslint plugins/browser vs repo-wide npm run lint — repo-wide lint is red at the base (src/frontend/eslint.config.mjs imports angular-eslint, which is not installed); scoped plugin lint passes, so the feature gate is scoped.`

### Amendment 2026-12-18 (owner feedback + override, base `4204e5e`)

Interpretation of the owner's first feedback (voice transcript): (1) a user without Chromium must be
guided and able to get a browser — not left with a bare 4503 close; (2) the product ships per OS
including a Tauri desktop carrier, so the design must not block it and the Tauri work is deferred
to a ticket. The owner's override then replaced the manual-install recommendation: the user must
not run install commands — the panel offers a **Download** button that downloads and installs the
right Chromium build for the user's OS and architecture. The in-app installer is therefore in
scope; only the Tauri native webview carrier is deferred
(`workdocs/ai/artifacts/TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`).

`DECISION FLAGGED FOR REVIEW: in-app Chrome installer in scope per the owner override vs the first planner's defer-to-ticket recommendation — the owner's newer instruction wins and is quoted verbatim in plan.md; the earlier recommendation is withdrawn.`

`DECISION FLAGGED FOR REVIEW: installer tool = spawned playwright-core@1.65.0 CLI child (`node node_modules/playwright-core/cli.js install chromium`, env PLAYWRIGHT_BROWSERS_PATH=<externals>/chromium/<platform>-<arch>/<version>) vs in-process registry API or dsh's @puppeteer/browsers — no new dependency (door 1); the in-process registry API exposes no abort/progress hook and itself forks entry/oopBrowserDownload.js for the download, so a spawned child is needed either way; PLAYWRIGHT_BROWSERS_PATH is read at module load, so the child env is the reliable override; @puppeteer/browsers would be a new dependency and is not installed.`

`DECISION FLAGGED FOR REVIEW: Chrome for Testing build from the playwright-core registry (158.0.8127.18, revision 1254; linux x64/arm64, darwin x64/arm64, win32 x64) vs dsh's pinned build 151.0.7922.71 — the installed playwright-core registry supplies the per-OS/arch URLs and supports x64/arm64 linux/darwin, but not win32 arm64 (422 unsupported-platform; manual path stays available).`

`DECISION FLAGGED FOR REVIEW: install verification = HTTPS CDN + Playwright's content-length check + INSTALLATION_COMPLETE marker + '<exe> --version' matching the registry version vs a pinned checksum/signature — playwright-core publishes no checksum manifest, so there is no upstream digest to verify against without an owner-supplied hash list; a Linux missing-shared-library failure is not a verification failure and enters the deps step instead.`

`DECISION FLAGGED FOR REVIEW: install progress on a dedicated GET /browser/chrome/install SSE route vs reusing the view SSE channel — the no-chrome state exists before any view stream and the install job is global, not view-scoped; states are authoritative and progress is best-effort from the CLI child output.`

`DECISION FLAGGED FOR REVIEW: install location = <externals>/chromium/<platform>-<arch>/<version>/ with externals defaulting to <HARNESS__HOME or ~/.decaf-harness>/externals (`resolveHarnessHome()` in `src/core/config.ts`, `BROWSER__EXTERNALS_DIR` override), git-ignored, its place in discovery now stated only in `plan.md` `## Chrome discovery`, newest installed version with marker and executable — owner correction: the downloaded Chromium goes to an `externals` folder inside the per-user harness home, not `BROWSER__DATA_DIR`; platform and version subfolders let several versions coexist; Playwright's `chromium-<revision>` directory sits inside the version folder.`

`DECISION FLAGGED FOR REVIEW: Linux deps step = after extraction, a missing shared library (`error while loading shared libraries`) enters state `installing-deps`; `platform` resolves the command from `/etc/os-release` (Debian/Ubuntu → `node node_modules/playwright-core/cli.js install-deps chromium`; Fedora/RHEL → `dnf install -y ...`; Arch → `pacman -S --needed --noconfirm ...`; unknown → Playwright `install-deps`), run through `IChromePrivilegeRunner` as `pkexec <argv>` with the exact command shown in the panel and a `sudo ...` manual fallback; decline (126), unavailable (ENOENT or 127) and failure keep the browser installed and reach `ready` with the matching `deps.status` — owner correction: the Download flow tries the root step itself through polkit (the harness never sees the password) instead of only printing a command; Playwright's own `install-deps` only supports apt-get (`coreBundle.js:33769-33815`), so dnf/pacman use the runtime-resolved package manager (package names unverified, recorded in `evidence/INSTALLER-CONTEXT.md`).`

`DECISION FLAGGED FOR REVIEW: macOS and Windows main path = portable Chrome for Testing archive extracted under `externals` with no administrator and no permission dialog; official Chrome installers (`.exe`, `.msi`, `.pkg`, `.dmg`) are never run in this spec and are recorded in `TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md` as an optional alternative — owner correction; `@puppeteer/browsers`/`install-deps` per-distro packages are not used.`

### Amendment 2026-12-21 (amend 3, base `97e8125`)

Source: `workdocs/ai/artifacts/HANDOFF-21-12-2026-07-browser-backend-with-chrome-install.md`. The
owner decided the discovery order and the family list on 2026-12-21; the words are in `plan.md`,
relayed by the orchestrator. Everything else in this amendment waits for the owner's review.

| Changed | Where |
| --- | --- |
| Discovery order, families, per-OS candidates, launch check, `searched` outcomes, in one place | plan `## Chrome discovery`; AC 6, 46, 47; C6, C48, C49 |
| `ready` after a declined Linux libraries step | AC 54, C56 |
| Tree and import table, new install component, both component specs run | plan `## Plugin structure`; AC 65-67; C67-C69 |

Drift fixed: `config.ts` and `platform.ts` were planned in `shared/`, which takes no `node:*`
import; the plugin was told to use `src/core/config.ts`, which it may not import; the approval
mapping relied on a listener running before the guard, which the pipeline does not allow
(`src/core/AGENTS.md`); `BUG-17-12-2026-05` and `-06` are closed and the frontend runner works; the
commit subject is `DECAF-895 ...`; new classes use `dcf-`; line references to the panel, the i18n
files and `src/core/config.ts` moved; the "Owner decision needed" note was stale.

`DECISION FLAGGED FOR REVIEW: `chrome.source:"externals"` only for a downloaded build that launches vs always after `ready` — AC 56 reaches `ready` even when the Linux libraries step is declined, and the owner's launch check would refuse that build; the panel keeps the manual command and the next status call probes again.`

`DECISION FLAGGED FOR REVIEW: the no-chrome flow as a new component `DcfHarnessBrowserChromeInstallComponent` in `ui/components/` vs more markup inside `BrowserPanelComponent` — the placement rule sends new UI to `ui/components/<name>/` and the panel stays where it is.`

`DECISION FLAGGED FOR REVIEW: `searched` entries as `{source, candidate, outcome}` vs plain strings — with a launch check, a user whose browser is installed but fails needs to see why; no consumer exists yet.`

`DECISION FLAGGED FOR REVIEW: boundaries checked by a jest test under `tests/unit/plugins/browser` vs a block in the root `eslint.config.js` — the terminal task may edit that file, and the test needs no shared file.`

## Shared files

`workdocs/ai/specs/features/terminal-plugin-owned-ui` did not exist when this was written
(2026-12-21), so the terminal side comes from the planner dispatch and `HANDOFF-21-12-2026-06`.
Read its spec again before starting a waiting slice.

| File | Browser needs it for | Slice |
| --- | --- | --- |
| `src/frontend/tsconfig.spec.json` | the plugin spec glob (below) | C69 in S11/S13 |
| `src/frontend/src/vitest.config.ts` | only if a browser spec needs an alias it lacks | C69 in S11/S13 |
| `PARITY.md` | section 4.1 rows | S8, S12 (C46, C64) |
| `package-lock.json` | sync after `playwright-core` is declared in `plugins/browser/package.json`; owner or orchestrator runs it, the build does not need it | after S1 |

Not needed: root `package.json`, root `eslint.config.js`, `jest.config.cjs`, root `AGENTS.md`,
`src/frontend/tsconfig.json`, `tsconfig.browser-app.json` (it already includes
`plugins/browser/src/{ui,shared}/**`).

**What the browser needs from the frontend runner.** `npm run test:frontend -- <spec>` works at the
base for `src/ui` specs, and answers "No tests found" for `plugins/browser/src/ui` because
`src/frontend/tsconfig.spec.json` includes no plugin path. It needs one `include` entry,
`../../plugins/*/src/ui/**/*.spec.ts`, which also serves the terminal. If the terminal task adds a
glob for `plugins/terminal` only, the browser adds its own line after that lands. The existing
`browser-panel.component.spec.ts` has never run in this runner, so failures may appear on its first run.

| Slices | Start |
| --- | --- |
| S1, S9, S2, S3, S4, S5, S6, S7, S10, C67 and C68 | now, in parallel with the terminal: they touch only `plugins/browser/**`, `tests/unit/plugins/browser/**`, `tests/integration/server/browser-plugin*` and `.gitignore` |
| S11 helper, component files, transport and i18n (C59-C62, C65) | now, after S10 |
| C69; S12 except `PARITY.md`; S8 | C69 waits for the spec glob; the `PARITY.md` rows wait for the terminal's last edit there |

The order inside the browser build is still sequential, one implementer: the structure test, the
driver seam and `chrome-probe.ts` first, because C6 needs them; then S1 with S9, S2-S7, S10, S11,
S12, S8. Both tasks share one working tree and one index: commit with explicit paths only.

## Regression test

required: the existing `tests/unit/plugins/browser/*.test.ts` and `plugins/browser/src/ui/helpers/*.spec.ts` pass unchanged (C62), and `browser-panel.component.spec.ts` guards the finished panel once it runs (C69).

## Throughput

- **Blocking first steps:** plugin bundle + shared config + `BrowserDriver` seam + `BrowserManager`
  skeleton first; every later slice (view registry, DOM pipeline, tools, SSE/REST) depends on the
  manager, settings service and driver seam.
- **Independent workstreams:** build sequentially. After the skeleton, `screencast/core.ts` +
  `permissions.ts` pure rules, the DOM pipeline port under `backend/dom/**`, and the tool
  wrapper/schemas could be disjoint batches, but `bundle.ts`, `services/**`, `src/index.ts` and
  `plugins/browser/package.json` are shared by every slice and must be sequenced; the smallest
  safe plan is one implementer running the slices in order (S1 → S2 → S3 → S4 → S5 → S6 → S7 → S8).
- **Shared mutable state:** `BrowserSettings` singleton row, the session runtime map, view registry
  and per-session busy/active-call sets are in-memory except the settings row; serialized per
  session/browser through the manager's action queue and the registry's resize chain; the
  settings row is written only through `BrowserSettingsService`.
- **Smallest safe decomposition:** one implementer, one slice per commit, because all slices share
  the bundle entry, service registry and schema/protocol contracts; splitting across parallel
  implementers would contend on those files. The amendment adds S9 (discovery + platform), S10
  (installer + `pkexec` deps + routes), S11 (panel flow + deps command/fallback + i18n) and S12
  (seam + docs + gitignore/portable archive), still sequential: S9 feeds S10, S10 feeds S11 and
  S12.

## Hypotheses

Not a bug task; no repro hypotheses. Facts confirmed before the spec:

- `plugins/browser/src/backend/index.ts` is an `export {}` stub; no browser bundle, controller,
  service or tool exists (DSH-MAP §1 target column is all new).
- The finished client addresses a view by `viewId` alone with optional `?sessionId=`
  (`plugins/browser/src/ui/browser-feed.ts:134-262`, shared `protocol.ts`), so the dsh key
  `<sessionId>:<tabId>` is replaced by `viewId` + optional association (D2).
- Decaf has no `session/disposed` event; `WORKSPACE_SESSION_ARCHIVED_CHANNEL`
  (`src/core/workspace/WorkspaceRegistry.ts:88`) is the archive hook (D5).
- Decaf `ToolRegistry` persists tool results as `{call, result, message}` under `tool/result`, so
  `browserContext` lives at `payload.result.meta.browserContext` (D8).
- Shared `BROWSER_PERMISSIONS.descriptors` are string labels, not CDP descriptors; the backend owns
  the CDP descriptor map (D4).
- `playwright-core@1.65.0` resolves from root `node_modules`; `puppeteer-core` is absent
  (`evidence/CHROMIUM-CONTROL-CONTEXT.md`).

## Baseline gates

Rerun at `97e8125` on 2026-12-21: plugin typecheck, root typecheck and `npx eslint plugins/browser`
exit 0; shared browser tests 3 suites / 17 tests; UI helper specs 6 files / 32 tests; the plugin
compiles (emitted to a temporary folder). Root build, root lint and the full suite were not rerun.
The table below is the first run.

Scoped to `plugins/browser` at base `c8730ab` (`evidence/BASELINE.md`,
`evidence/baseline-raw.log`):

| Gate | Command | Result |
| --- | --- | --- |
| Plugin typecheck | `npx tsc -p plugins/browser/tsconfig.json --noEmit` | exit 0 |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| Shared browser tests | `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/plugins/browser" --runInBand --verbose` | exit 0, 3 suites / 17 tests |
| UI helper specs | `npx vitest run plugins/browser/src/ui/helpers --cache=false` | exit 0, 6 files / 32 tests |
| Plugin lint | `npx eslint plugins/browser` | exit 0 |
| Plugin build | `npm --prefix plugins/browser run build` | exit 0 |
| Root build | `npm run build` | exit 0 (20.6 s) |
| Full repo lint | `npm run lint` | exit 2 pre-existing (`angular-eslint` missing in `src/frontend/eslint.config.mjs`) |

## Previous browser-plugin plan — kept, changed, dropped

The earlier `workdocs/ai/specs/browser-plugin/{analysis.md,plan.md}` was written before the client
was built and is not in the spec-lean schema. Reused for the backend scope:

- **Kept:** shared settings validator/model and its `/browser/settings` GET/PUT surface (now with
  `{state, chrome, activeSessions}` status), shared `urlPolicy` + harness-port refusal, the 13-row
  permission table, view-scoped SSE + REST routes with `viewId` and optional `sessionId`, owned vs
  shared view modes, URL policy, frame pacing constants, 16 agent tools + `browser_recall`,
  approval/access guards, Chrome discovery and no-chrome 4503, headed identity, window-fit,
  `PARITY.md` §4.1 update, dsh file inventory (reverified and corrected in `evidence/DSH-MAP.md`).
- **Changed:** controller routes are exactly the finished client's view-scoped paths; frame pacing
  is server-paced SSE with no client `ack` (drop-oldest at 64); Chromium driver is P2
  `playwright-core` behind `BrowserDriver` instead of `puppeteer-core` direct; session cleanup uses
  `workspace/session-archived`; `browserContext` path is `payload.result.meta.browserContext`;
  `browser_view_elements` writes JPEG files instead of LLM image attachments;
  `browser_recall` keeps bundles/records/observation reads and drops legacy facts; `GET
  /browser/chrome/status` returns `{state, chrome, activeSessions}` without an install phase;
  added `BrowserEnvironment` config keys (`BROWSER__DATA_DIR`, `BROWSER__ALLOWED_LOOPBACK`,
  `BROWSER__MAX_VIEWS`, `BROWSER__GRACE_MS`); approval maps onto the harness `tools/pre-execute`
  guard; browser tools keep dsh's no-URL-policy behavior (viewer only).
- **Dropped:** Chrome download installer (`chrome-install.ts`, `@puppeteer/browsers`), dsh context
  surface rewriting (`browser-context.ts`, `browser-memory.ts` surface prep,
  `browser-state-notice.ts`), `browser_recall` fact records, Tauri/iframe/`browser.probe`, CDP
  tape/stats instrumentation, `host-compat.ts`, and LLM image parts. **Revised by the 2026-12-18
  amendment: the installer is in scope (ported on `playwright-core`'s CLI; `@puppeteer/browsers`
  stays dropped), the Tauri carrier is deferred to the ticket, and the official Chrome installer
  is out of scope.**

## Complexity

- Score: 9
- Justification: ports the full ~17.1k-line dsh browser backend across multiple subsystems
  (runtime/manager, 10.9k-line DOM/CDP pipeline, 16 tools + recall, SSE/REST view registry), now
  with the in-app Chrome installer (child-process lifecycle, SSE progress, cancel/timeout/size/
  verify failure modes, `pkexec` Linux deps step through a fakeable privilege runner, `externals`
  layout under the harness home), a per-OS platform module, the `IBrowserViewSource` seam, and a
  panel no-chrome/Download/deps UI slice with en/pt copy — 67 ACs, 69 checks, 9 one-way doors,
  >100 files; still above the single-builder budget and requires sequential slices.

## Tokens

- planner: not available
- implementer: not available

## Implementation

Build of 2026-12-21, on `spec/terminal-plugin-owned-ui`, one commit per slice from `c27607f` to
`7d21241`. All 69 checks have a passing proof.

### What was done

- **S1, S9:** settings row, environment, platform module and discovery. A candidate counts only when
  it launches. `GET /browser/chrome/status` explains the no-chrome state.
- **S2, S3:** agent browser on `playwright-core` behind `IBrowserDriver`, protocol client and page
  snapshot ported from dsh.
- **S4:** 16 tools, `browser_recall`, approval rule, access stop and prompt section.
- **S5 to S7:** event stream and commands, frame pacing, input, element selection, permissions,
  sign-in, owned and shared views.
- **S10:** the download runs the Playwright CLI in its own process group, with a filtered
  environment, a size limit and a time limit. `pkexec` is used only for the Linux libraries.
- **S11, S13:** `DcfHarnessBrowserChromeInstallComponent`, its feed and flow, the texts in English
  and Portuguese, the structure test, and the plugin specs in the frontend runner.
- **S8, S12:** README, AGENTS, PARITY, lockfile and `NOTICE`.

### Data shape

- Row `browser` of `harness_browser_settings`.
- `tool/result` event, `payload.result.meta.browserContext`: `{version: 1, observation?, imageRuntimeId?,
  imageDomId?, imageTabId?, accessFailure?}`.
- `<externals>/chromium/<platform>-<arch>/<version>/chromium-<revision>/` with `INSTALLATION_COMPLETE`.
- Views, install job and permission decisions live in memory.

### Flagged decisions

1. DECISION FLAGGED FOR REVIEW: `BROWSER__INSTALL_MAX_BYTES` defaults to 1 GiB vs the 256 MiB of the
   plan. The unpacked build, with the headless shell the CLI adds, takes about 730 MB: the planned
   value would fail every install. Adding `--no-shell` to the CLI would save about 295 MB; the
   arguments stayed as AC 48 writes them.
2. DECISION FLAGGED FOR REVIEW: identity through the `userAgent` and `locale` of the Playwright
   context vs porting `auto-identity.ts`. Playwright does not expose the child sessions that file
   needs, and its own values are right on popups and frames.
3. DECISION FLAGGED FOR REVIEW: a tab the user selects by hand in a visible Chrome is not followed vs
   dsh, which follows it. Playwright reports every page as visible. A popup does become the active tab.
4. DECISION FLAGGED FOR REVIEW: the URL policy of an owned page uses the protocol `Fetch` pause vs
   request interception of the driver, which does not see redirects.
5. DECISION FLAGGED FOR REVIEW: the refused accesses of a turn are counted in memory vs read from the
   session log before each step. A server restart forgets them.
6. DECISION FLAGGED FOR REVIEW: event streams are written on the response vs the `@Sse` decorator,
   which hides the back-pressure that AC 30 needs.
7. DECISION FLAGGED FOR REVIEW: when the libraries are still missing, the panel does not open the view
   by itself vs AC 58, which retries on every `ready`. The browser cannot open then, and the retry
   would remove the command AC 54 wants kept. **Check again** retries, and the command stays when the
   browser still does not open.
8. DECISION FLAGGED FOR REVIEW: on Windows the version is read by launching the browser vs
   `--version`, which opens a window there and prints nothing. Not tested on a Windows machine.
9. DECISION FLAGGED FOR REVIEW: after the first archive the install stays in `extracting` while the
   CLI downloads the smaller ones vs going back to `downloading`, which AC 50 does not allow.
10. DECISION FLAGGED FOR REVIEW: the structure test accepts `reflect-metadata` in `ui/` and `vitest`
    in specs vs the literal import table. Existing files already use them.
11. DECISION FLAGGED FOR REVIEW: the lockfile also loses `"dev": true` on `playwright-core` vs
    changing only the entries of the plugin. With it, an install without dev dependencies would leave
    the plugin without its driver.
12. DECISION FLAGGED FOR REVIEW: `plugins/browser/NOTICE` was added vs not in the plan. Part of the
    ported code came to dsh under the MIT license, which asks for its notice.
13. DECISION FLAGGED FOR REVIEW: the primary button of the panel overlays uses the harness primary
    tokens vs its old classes. In the dark palette it was white text on light grey.

14. DECISION FLAGGED FOR REVIEW: each panel gets a view id of its own vs the fixed `view`. With the
    fixed id two windows shared one page and the first one stopped receiving frames. A reload or a
    remount of the panel no longer finds its earlier page, which closes after 30 s.
15. DECISION FLAGGED FOR REVIEW: approved text was edited: the default of `installMaxBytes` in
    `plan.md` (config table, AC 52 and assumptions) and the `Run panel` paths in `checks.md`, vs
    leaving both wrong. No check claim changed.

### Defects found and fixed on the way

- `browser-feed.ts`: a server event named `error` also reaches `EventSource.onerror`, so the panel took
  every server error for a lost connection and reconnected. Seen only against the real server; now
  covered by `feed.spec.ts`.
- `browser-panel.component.spec.ts` had never run. The panel opens its feed after the first render, so
  `mount` now waits for it. One assertion read the `value` attribute of a property binding, which is
  always null; it was removed, and the next line already checks the value itself.
- `screencastNoChrome` sent the user to a settings screen that does not exist.

### Points for attention

- `chromePath` cannot be cleared through `PUT /browser/settings`: the shared validator refuses an
  empty value.
- Enabling the browser in the settings adds its tools at once. Disabling it keeps them, and they
  answer that the browser is disabled.
- Once authorized, the root command cannot be stopped: a cancel leaves it to finish by itself.
- The dnf and pacman package names are not verified on those systems.
- The real download was not run: it is the main path without a real proof. macOS and Windows were
  covered only by pure tests. On Windows there are no process groups, so a cancel may leave the
  process that downloads running until it ends.
- `check_proofs.py` was not run: other tasks have uncommitted frontend changes in this tree. The proofs
  below were run by hand.

### Frontend report

- **Skills:** `harness-ui-components`, `decaf-angular-component`, `decaf-angular-styling`,
  `decaf-angular-testing`, `frontend-design`.
- **Reference map:** target `plugins/browser/src/ui/components/harness-browser-chrome-install/`;
  analog, the blocked notice of `browser-panel.component.html` and its slots in `ui/theme.ts`
  (`blocked*`, `cardButton*`, `toolButton`); structure from
  `src/ui/harness/chat/harness-rewind-confirm`; copy action from
  `src/ui/agent/components/chat-code-block`; kit: `ngx-decaf-button`, `ngx-decaf-icon`,
  `ngx-decaf-progress`; tokens `--dcf-harness-color-primary` and its contrast pair.
- **Deviation:** native `details` for the manual commands, because the library has no accordion.
- **Checked in the running app** (real server and Angular dev server, pretended host and download):
  light and dark, offer, manual commands, progress, failure, libraries step, manual command, and the
  view opening on a real Chrome after the install, and a new check with the libraries still missing. Pictures in `evidence/ui/`. No picture of the
  state before the change was taken: the panel had no backend before this
  build, so its no-chrome state could not be reached in the app, and the baseline holds only a dead
  view. The old notice is the one a server without the payload still gets.
- **Quality:** focus moves with the action, status and failure are announced, icon buttons have names,
  the section is named by its title, no password field: verified by spec. Contrast was judged by eye
  only. Portuguese texts and a screen reader were not checked in the app.

### Fix round 1

Commits: `2b7e05d` and `d9e2851` (failing tests and the reviewer's evidence), `c9db814` (backend),
`d95b957` (texts), `c323d3c` (panel), `71f926f` (documents).

**One rule for the waits.** Each owner has an end that can be checked: the session and the plugin
(`BrowserRuntimeService.lifetime`), the view (`ended`, and the `turn` of `ScreencastView`), the
install job, the discovery. What waits takes it before the first wait and checks it after each one.
The waits found:

| Wait | What outlived its owner | Now |
| --- | --- | --- |
| `showOwned`: discovery, leaving the old page | a browser nobody closed (finding 1) | stops |
| `show`: session check | the same, and a listener on the agent's browser | stops |
| `BrowserManager.launch`: executable | a launch only to be closed | fails with "closing" |
| `ScreencastView.bind`: session, frame tree, guard | a protocol session on the agent's page | detached, nothing more is sent |
| `startScreencast`, `castAgain` | frames for nobody | stops |
| `leavePage`: unbind | closing `tab0` of a browser that came later | keeps its own browser |
| `restart`: closing the old browser | an archived session got its browser back | stops |
| tool call: settings | an archived session got a browser | aborted |
| `teardown` after a new activation | forgot the new browser | compares it |
| `start` of the install: discovery | a download after `dispose` or `DELETE` (finding 2) | the job exists before the search |
| install: preparing the folder, measuring | a download after the end | checks the signal |
| `installLibraries`: `os-release` | the permission dialog after a cancel | ends as declined |
| discovery: each candidate | launches after the plugin stopped | stops |

**Popups.** The browser of the views holds each new page before its first request and closes it
(`Target.setAutoAttach` with `waitForDebuggerOnStart`); `Page.windowOpen` gives the address, which
loads in the page through the policy. Checked on Chrome, Chromium and Edge. The page script also
covers `<base target>` and links clicked with Ctrl, Shift or the middle button.

**Reinstall.** A cancelled or failed install keeps a complete earlier build and removes only what has
no marker. A build that fails its own check is still removed.

**Panel.**

1. At the limit, the page that has waited longest for its viewer gives its place. With every view
   attached, the new one says that the limit is reached, and the text goes when a page shows.
2. Both streams are read with `fetch` and send the token in the header. A refused token stops with its
   own notice. The install stream connects again with the delays of the panel, then gives up.
3. The focus goes to **Check again** when the libraries step ends.

Decisions of the round:

16. DECISION FLAGGED FOR REVIEW: a reader of its own (`ui/helpers/event-stream.ts`) vs
    `readSseStream` of `src/ui/harness/api`. That one takes no headers, hides the status of a refused
    request, is not exported by `@harness/ui`, and the plugin build cannot resolve that alias.
17. DECISION FLAGGED FOR REVIEW: every 404 of the stream means that the backend is missing vs only the
    ones with a "Cannot GET" text. A disabled plugin answers an empty 404; a session that is gone comes
    as a close event.
18. DECISION FLAGGED FOR REVIEW: a window opened by a frame of another site is closed and not followed
    vs following it as before. Its address is not reported on the page session.
19. DECISION FLAGGED FOR REVIEW: the browser opens a link clicked with Ctrl by itself and may send its
    first request before the page is held. The page script turns those clicks into navigations; a page
    that hides the link from the script (a detached element) is the known remainder.

Points for attention: the policy covers the main frame, as AC 42 says; a frame inside a page can still
reach the harness port. No route of the plugin's panel calls `/browser/chrome/status`. Commit
`d95b957` also carries nine lines per language of another task (`skillSource`), written to the same
files between the check and the commit.

Proofs: `evidence/fix1-probes.txt` (the reviewer's probes) and `evidence/fix1-live.txt` (server with a
dummy token: 6 reopens and 6 reloads in 6 s, one 401 and no retry, focus), with pictures in
`evidence/ui/`.

### Documented symbols

Every exported symbol of `plugins/browser/src/backend/**`, `shared/view-source.ts`, the new types of
`shared/protocol.ts`, the new classes of `shared/errors.ts`, `BROWSER_CHROME_INSTALL_PATH`,
`ui/transport/browser-install-feed.ts`, `ui/helpers/install-flow.ts` and
`DcfHarnessBrowserChromeInstallComponent` with its theme and README. Updated: `BrowserPanelComponent`
(`noChrome`, `installEvent`, `viewId`, `handleRetry`).

### Proofs

`npx tsc -p tsconfig.json --noEmit`, `npx tsc -p plugins/browser/tsconfig.json --noEmit`,
`npm --prefix plugins/browser run build`, `npx eslint plugins/browser`, and
`npx tsc -p tsconfig.app.json --noEmit` and `-p tsconfig.spec.json` in `src/frontend`: no output at `c323d3c`; the last two depend on the
work of other tasks in the same tree.

Run unit:

```
    ✓ [C9] adds no tool and no prompt section while the settings turn the browser off (22 ms)
    ✓ [C11] closes the browser of an archived session, and every browser when the plugin stops (63 ms)
    ✓ [C45] restarts the running browsers when the headless setting changes (37 ms)
    ✓ [C6] lets each source win when every earlier one is absent (102 ms)
    ✓ [C6] falls through a candidate that is missing, not executable or does not launch, and records why (24 ms)
    ✓ [C6] takes the newest complete build of the downloads and of the Playwright cache (30 ms)
    ✓ [C6] shares one run between concurrent calls, remembers a pass and never a miss (83 ms)
      ✓ [C6] checks the file, then launches it headless over the pipe and closes it (2 ms)
      ✓ [C6] reports a launch that fails or does not end in time, and kills what it left (21 ms)
    ✓ [C44] starts no browser when the plugin disabled during the discovery (23 ms)
    ✓ [C44] starts no browser when the view closed during the discovery (22 ms)
    ✓ [C44] starts no browser when the plugin disabled during the session check (41 ms)
    ✓ [C44] starts no browser when the view closed during the session check (41 ms)
    ✓ [C44] starts no browser when the viewer gone during the session check (42 ms)
    ✓ [C44] starts no browser when it is closed while the executable is looked for (1 ms)
    ✓ [C44] leaves the agent's browser alone when the plugin disabled during the session check (50 ms)
    ✓ [C44] leaves the agent's browser alone when the view closed during the session check (47 ms)
    ✓ [C44] leaves the agent's browser alone when the viewer gone during the session check (47 ms)
    ✓ [C44] releases its session on the agent's page when the plugin disabled while binding (54 ms)
    ✓ [C44] releases its session on the agent's page when the view closed while binding (52 ms)
    ✓ [C44] releases its session on the agent's page when the viewer gone while binding (53 ms)
    ✓ [C44] closes its own page, and not the first page of the browser that came after (177 ms)
    ✓ [C11] does not come back from a restart (69 ms)
    ✓ [C11] aborts what was waiting for it, and starts afresh for a later call
    ✓ [C44] launches no further candidate (8 ms)
    ✓ [C10] launches over the pipe with the window size, and without the sandbox only when asked (56 ms)
    ✓ [C10] presents a headed identity in the language of the host (29 ms)
    ✓ [C11] closes the browser and its sessions, and kills a process that does not end (3060 ms)
    ✓ [C13] asks for a new start after the browser was closed from outside (52 ms)
    ✓ [C14] fits the window to the viewport in at most four rounds (27 ms)
    ✓ [C15] tells the viewers when a tool call starts and ends
    ✓ [C45] restarts in the new mode with the same tabs in order and the same active tab (80 ms)
    ✓ starts one browser for concurrent tabs, and follows the page a page opens (28 ms)
    ✓ reports an executable that does not start, and closes a browser that was still starting (28 ms)
    ✓ changes the visit only when the main frame navigates (26 ms)
    ✓ [C16] starts with a complete, versioned observation with element and view markers (1013 ms)
    ✓ [C17] renders the pruned accessibility tree as markdown, and html by default (1011 ms)
    ✓ [C18] sends only what changed after an action, and everything when asked to observe (1033 ms)
    ✓ [C19] puts what is seen after a navigation in a new visit (1012 ms)
    ✓ [C20] registers the 16 tools in order plus the recall, and the prompt section (3 ms)
    ✓ [C21] asks for approval for the 12 tools that act on a page, as the mode says
    ✓ [C12] refuses a second call while one runs for the session (78 ms)
    ✓ [C11] opens no browser for a call whose session ended while it was starting (1 ms)
    ✓ [C13] asks for a new start on the call after the browser was closed (28 ms)
    ✓ [C22] returns the extraction guide alone, and needs a script or the guide (1 ms)
    ✓ [C23] refuses a wait outside the allowed range without waiting (28 ms)
    ✓ [C24] refuses numbers of a page that changed, and sends no input (1005 ms)
    ✓ [C25] blocks a site that answers with a challenge and stops the turn after three failures (1007 ms)
    ✓ [C26] saves a long script result and returns its start and its path (1048 ms)
    ✓ [C27] saves one image per element found and says when some are missing (1007 ms)
    ✓ [C28] recalls visits, exact slices and extracted records, and refuses bad arguments (1011 ms)
    ✓ [C9] answers with an error while the browser is turned off (1 ms)
    ✓ stops a call that takes longer than the limit, and runs the next one (61 ms)
    ✓ [C30] fits the page to the clamped panel, loads the address and sends state, tabs and a frame (59 ms)
    ✓ [C8] sends the no-chrome payload with the error and the close (1 ms)
    ✓ [C44] closes with 1011 when the browser does not start (1 ms)
    ✓ [C31] forwards a frame at once and acknowledges it one pace later (54 ms)
    ✓ [C31] keeps the newest 64 frames for a viewer that falls behind (53 ms)
    ✓ [C32] accepts the 23 commands at their own path (82 ms)
    ✓ [C32] refuses a malformed or unknown command without reaching the view (2 ms)
    ✓ [C33] refuses forbidden addresses with 423 and the reason, and lets local servers through (54 ms)
    ✓ [C33] refuses a forbidden address on open and leaves a page ready for another one (52 ms)
    ✓ [C34] answers 404 without a stream and 409 for the fifth page (214 ms)
    ✓ [C35] sends mouse, wheel, keys and text as protocol input, a release after its press (64 ms)
    ✓ [C36] shows dialogs and select lists, and answers them in the page (53 ms)
    ✓ [C36] asks for sign-in one question at a time, never logs it, and gives up after 60 s (54 ms)
    ✓ [C37] selects elements with capped fields, ends on Escape and limits the cursor events (159 ms)
    ✓ [C38] stops the frames while the panel is dragged and resumes at the last size (78 ms)
    ✓ [C38] applies one size at a time and skips the ones in between (104 ms)
    ✓ [C40] emulates a fixed size, fits a headless window and leaves a visible one alone (78 ms)
    ✓ [C40] reports the measured size of a visible browser (2 ms)
    ✓ [C14] emulates the panel size when the window cannot be measured (1 ms)
    ✓ [C39] lists the 13 rows in order and applies a decision with the protocol descriptors (53 ms)
    ✓ [C39] marks a plain http site outside this machine as insecure (51 ms)
    ✓ [C39] asks once for calls of the same row, one question at a time, and remembers the answer (53 ms)
    ✓ [C39] denies a question after 60 s without storing it, and at once without a viewer (56 ms)
    ✓ [C41] closes with 4404 when the session does not exist (8 ms)
    ✓ [C41] shows the active tab through a session of its own and follows the agent (617 ms)
    ✓ [C41] leaves the agent's pages open when the viewer goes (56 ms)
    ✓ [C15] shows when the agent is working (52 ms)
    ✓ [C41] brings a panel with a page of its own to the browser the agent opens (103 ms)
    ✓ [C44] closes with 1012 while the session exists and with 4404 when it is gone (104 ms)
    ✓ [C45] closes with 1012 when the browser restarts in another mode (60 ms)
    ✓ [C44] closes with 1012 when the browser ends by itself (57 ms)
    ✓ [C42] keeps the page 30 s for the viewer to come back, then closes it (53 ms)
    ✓ [C42] gives the place of the oldest page without a viewer to a new one (309 ms)
    ✓ [C42] opens again every time a panel is closed and opened quickly (408 ms)
    ✓ [C43] denies downloads and file choosers and keeps links in the page (51 ms)
    ✓ [C43] is not served when downloads cannot be denied (27 ms)
    ✓ [C43] checks every main-frame request, redirects included, and follows popups into the page (88 ms)
    ✓ [C44] releases every view, browser, timer and listener when the plugin stops (52 ms)
    ✓ [C63] drives the transport through a source with no Chromium behind it (1 ms)
    ✓ [C46] README.md names the routes, the configuration, the download and the deferred carrier (2 ms)
    ✓ [C46] AGENTS.md names the routes, the configuration, the download and the deferred carrier (1 ms)
    ✓ [C46] PARITY.md names the routes, the configuration, the download and the deferred carrier (1 ms)
    ✓ [C46] documents the recall tool and the ported installer
    ✓ [C64] README.md tells the discovery order and the seam of the views (1 ms)
    ✓ [C64] AGENTS.md tells the discovery order and the seam of the views (1 ms)
    ✓ [C64] PARITY.md tells the discovery order and the seam of the views
    ✓ [C64] ships no code of the desktop carrier (12 ms)
    ✓ [C47] depends on playwright-core only, and imports it only in the backend (6 ms)
    ✓ [C50] answers 202 and downloads one build into the externals folder of its version (23 ms)
    ✓ [C50] selects the portable archive of linux x64
    ✓ [C50] selects the portable archive of linux arm64 (1 ms)
    ✓ [C50] selects the portable archive of darwin x64
    ✓ [C50] selects the portable archive of darwin arm64
    ✓ [C50] selects the portable archive of win32 x64
    ✓ [C51] starts one download for simultaneous requests, and none once a browser is there (15 ms)
    ✓ [C53] cancels the download, removes the partial files and does nothing when idle (10 ms)
    ✓ [C53] cancels only the root step while the libraries are being installed (13 ms)
    ✓ [C53] downloads nothing after a dispose during the search (33 ms)
    ✓ [C53] downloads nothing after a cancel during the search (32 ms)
    ✓ [C53] asks for no permission after a dispose before the root step (12 ms)
    ✓ [C53] asks for no permission after a cancel before the root step (11 ms)
    ✓ [C53] starts no download after a dispose while the folder is prepared (1 ms)
    ✓ [C53] starts no download after a cancel while the folder is prepared (2 ms)
    ✓ [C55] keeps a complete earlier build when a new install is cancelled or fails (18 ms)
    ✓ [C54] removes an earlier build that does not pass its check (12 ms)
    ✓ [C54] reports why it failed and removes the partial files (1195 ms)
    ✓ [C55] starts again from an empty folder after a failure and after a cancel (30 ms)
    ✓ [C57] refuses a machine without a published build (1 ms)
    ✓ [C58] shows the exact command and ends ready when the step is installed (17 ms)
    ✓ [C58] shows the exact command and ends ready when the step is declined (17 ms)
    ✓ [C58] shows the exact command and ends ready when the step is unavailable (18 ms)
    ✓ [C58] shows the exact command and ends ready when the step is failed (17 ms)
    ✓ [C58] ends as failed when the libraries are still missing, and needs no step when none is (19 ms)
    ✓ [C58] reads the end 0 of pkexec as installed (1 ms)
    ✓ [C58] reads the end 126 of pkexec as declined
    ✓ [C58] reads the end 127 of pkexec as unavailable
    ✓ [C58] reads the end 1 of pkexec as failed
    ✓ [C58] reads the end error of pkexec as unavailable (1 ms)
    ✓ [C53] stops pkexec without waiting for it
    ✓ [C50] runs the CLI with the target folder and none of the server keys (28 ms)
    ✓ [C54] fails with the exit code and stops an archive that is too large (47 ms)
    ✓ [C53] stops the CLI and the processes it started (30 ms)
    ✓ [C53] kills a download that ignores the stop for 5 s (2 ms)
    ✓ finds the CLI of the playwright-core the plugin depends on
    ✓ [C66] keeps the downloads out of git and never runs an official installer (9 ms)
    ✓ [C49] lists the linux browsers by name in PATH, then fixed and flatpak paths (2 ms)
    ✓ [C49] tries a path found twice once, at its first position
    ✓ [C49] lists the macOS bundles in the system folder, then in the user folder (1 ms)
    ✓ [C49] lists the Windows paths under the three roots and skips an unset one (1 ms)
    ✓ [C49] resolves the Playwright cache folder of each system
    ✓ [C49] normalizes the architecture and lays the builds out by platform, architecture and version (1 ms)
    ✓ [C49] selects the published build of each platform and none for win32 arm64
    ✓ [C49] is pinned to the browser version of the installed playwright-core (1 ms)
    ✓ [C49] resolves the libraries command from os-release
    ✓ [C49] lists the manual commands of each system (1 ms)
    ✓ [C49] needs a display on linux only, and spawns nothing itself
    ✓ defines the panel identity, defaults and limits (1 ms)
    ✓ defines the frame pacing constants
    ✓ lists the 13 site permission rows in dsh order
    ✓ exports the dsh defaults (1 ms)
    ✓ accepts an empty patch and a valid full patch
    ✓ rejects non-object payloads and wrong field types (1 ms)
    ✓ rejects relative chromePath and outputDir
    ✓ keeps outputDir inside the browser data dir (1 ms)
    ✓ handles POSIX and Windows path helpers
    ✓ builds the BrowserSettings model with defaults and provided values (1 ms)
    ✓ exposes BaseError subclasses with status codes
    ✓ [C67] keeps the agreed tree and reports what does not match it (2 ms)
    ✓ [C68] keeps every import inside its layer and reports the ones that cross (30 ms)
    ✓ [C62] has every text of the install screen in English and Portuguese, with the same values (5 ms)
    ✓ parses allowlists and folds the always-allowed loopback set (1 ms)
    ✓ classifies addresses and loopback shapes (1 ms)
    ✓ refuses invalid and non-http schemes
    ✓ allows public hosts and refuses link-local and dns failures (1 ms)
    ✓ always allows loopback literals and localhost, but never the harness port (1 ms)
    ✓ allows loopback-resolving names only through the explicit allowlist
Test Suites: 14 passed, 14 total
Tests:       169 passed, 169 total
```

Run integration:

```
    ✓ [C2] answers 404 on every browser route when the plugin is not enabled (69 ms)
    ✓ [C1] boots from the allowlist with the browser bundle and no error, and is listed (494 ms)
    ✓ [C3] serves the settings, their defaults and the display of the host (16 ms)
    ✓ [C5] refuses an invalid field with 422 and saves nothing (28 ms)
    ✓ [C48] explains the no-chrome state with platform, candidates and install options (8 ms)
    ✓ [C7] reports the browser found, or that the plugin is turned off (26 ms)
    ✓ [C2] answers 404 on every browser route once the plugin is disabled (48 ms)
    ✓ [C52] streams every step of the install, and its current state to who arrives later (82 ms)
    ✓ [C56] finds the installed browser with no restart, once it launches (12 ms)
    ✓ ends the open streams when the plugin stops, and gives none to HEAD (25 ms)
    ✓ [C53] answers 200 to a cancel with nothing to cancel (4 ms)
    ✓ [C16] observes and drives a page, and shows it to a viewer (2567 ms)
    ✓ [C30] opens a page of its own for a viewer without a session (331 ms)
    ✓ [C43] sends no request for a window before the URL policy, and closes the browser with the view (4115 ms)
    ✓ [C4] returns the saved settings after the server restarts (4964 ms)
    ✓ [C29] streams the events of a view, registered before its first command (29 ms)
    ✓ [C34] answers 404 without a stream, 422 on a malformed body and 409 for the fifth page (33 ms)
    ✓ [C33] keeps the harness itself out of reach of a view (15 ms)
Test Suites: 1 skipped, 5 passed, 5 of 6 total
Tests:       1 skipped, 18 passed, 19 total
```

Run ui:

```
 ✓ plugins/browser/src/ui/helpers/dev-fixture.spec.ts > dev fixture guard > recognizes the explicit query flag 2ms
 ✓ plugins/browser/src/ui/helpers/dev-fixture.spec.ts > dev fixture guard > allows the fixture only in a dev build with an opt-in 0ms
 ✓ plugins/browser/src/ui/helpers/reconnect-plan.spec.ts > closePlan > stops with notices for 4404, 4503 and unknown codes 2ms
 ✓ plugins/browser/src/ui/helpers/reconnect-plan.spec.ts > closePlan > retries 1013 with the busy delay 0ms
 ✓ plugins/browser/src/ui/helpers/reconnect-plan.spec.ts > closePlan > backs off on 1012, 1006, 1001 and 1005, then reports lost 1ms
 ✓ plugins/browser/src/ui/helpers/frame-codec.spec.ts > frame codec > round-trips bytes through base64 3ms
 ✓ plugins/browser/src/ui/helpers/frame-codec.spec.ts > frame codec > parses the binary frame header 1ms
 ✓ plugins/browser/src/ui/helpers/frame-codec.spec.ts > frame codec > decodes SSE frame events and rejects malformed payloads 1ms
 ✓ plugins/browser/src/ui/helpers/frame-codec.spec.ts > frame codec > draws only the newest decoded frame and closes older bitmaps 0ms
 ✓ plugins/browser/src/ui/helpers/frame-codec.spec.ts > frame codec > skips corrupt frames 1ms
 ✓ plugins/browser/src/ui/helpers/input-mapping.spec.ts > input mapping > maps canvas coordinates to page coordinates 2ms
 ✓ plugins/browser/src/ui/helpers/input-mapping.spec.ts > input mapping > computes the CDP modifier bitmask and pointer buttons 1ms
 ✓ plugins/browser/src/ui/helpers/input-mapping.spec.ts > input mapping > serializes text, resize and measures the panel 0ms
 ✓ plugins/browser/src/ui/helpers/input-mapping.spec.ts > input mapping > tracks IME composition and emits one text on end 1ms
 ✓ plugins/browser/src/ui/helpers/input-mapping.spec.ts > input mapping > resize follower > tells a drag from its end, sending nothing in between 2ms
 ✓ plugins/browser/src/ui/helpers/input-mapping.spec.ts > input mapping > resize follower > cancels a drag without ending it 0ms
 ✓ plugins/browser/src/ui/helpers/input-mapping.spec.ts > input mapping > computes toolbar and preview rules 1ms
 ✓ plugins/browser/src/ui/helpers/event-stream.spec.ts > event stream reader > reads events that arrive in pieces, and skips the pings 23ms
 ✓ plugins/browser/src/ui/helpers/event-stream.spec.ts > event stream reader > tells the status of a refused request, and none when nobody answers 1ms
 ✓ plugins/browser/src/ui/helpers/client-url-policy.spec.ts > client URL policy > adds https to bare hosts and keeps explicit http(s) 2ms
 ✓ plugins/browser/src/ui/helpers/client-url-policy.spec.ts > client URL policy > refuses invalid input and forbidden schemes 0ms
 ✓ plugins/browser/src/ui/helpers/client-url-policy.spec.ts > client URL policy > blocks loopback spellings of the harness port first 1ms
 ✓ plugins/browser/src/ui/helpers/client-url-policy.spec.ts > client URL policy > allows loopback literals and localhost on other ports 1ms
 ✓ plugins/browser/src/ui/helpers/client-url-policy.spec.ts > client URL policy > requires the allowlist for other loopback-shaped authorities 0ms
 ✓ plugins/browser/src/ui/helpers/client-url-policy.spec.ts > client URL policy > allows the GUI itself on a non-loopback deployment 0ms
 ✓ plugins/browser/src/ui/helpers/client-url-policy.spec.ts > client URL policy > decides loopback sandbox allowance and harness port 1ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > maps HTTP statuses and server close reasons to close codes 2ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > sends the token in the header of the stream and of the commands, never in the address 71ms
 ✓ plugins/browser/src/ui/helpers/install-flow.spec.ts > no-chrome install flow > [C59] offers the download with its version, host and size, and requests nothing before the click 3ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > addresses a view without a session by its id, and sends no empty token 51ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > delivers the events of the stream 102ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > reports 1006 when the server does not answer or the stream ends 154ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > tells a refused token and a missing backend from a lost connection 153ms
 ✓ plugins/browser/src/ui/helpers/install-flow.spec.ts > no-chrome install flow > [C60] sends one POST, follows one stream, cancels with DELETE and reports ready once 432ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > honours the server close event { code: 4503, reason: 'missing chrome' } and leaves the stream 102ms
 ✓ plugins/browser/src/ui/helpers/install-flow.spec.ts > no-chrome install flow > connects again when the stream drops, and gives up when the server refuses it 155ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > honours the server error event { t: 'error', code: 'restarted', message: 'browser restarted' } and leaves the stream 101ms
 ✓ plugins/browser/src/ui/helpers/install-flow.spec.ts > no-chrome install flow > gives up on a server that does not come back 103ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > honours the server error event { t: 'error', code: 'no-chrome', message: 'none', noChrome: {} } and leaves the stream 101ms
 ✓ plugins/browser/src/ui/helpers/feed.spec.ts > http browser feed > leaves the previous stream on reopen and on close, without reporting it 102ms
 ✓ plugins/browser/src/ui/helpers/install-flow.spec.ts > no-chrome install flow > [C61] offers a retry with the message of each failure 203ms
 ✓ plugins/browser/src/ui/helpers/install-flow.spec.ts > no-chrome install flow > [C65] shows the command being run, then only the one left to the user 304ms
      Tests  42 passed (42)
```

Run panel (with the registration spec; run on a copy of `71f926f` without the files tab that another task
is moving, because the shared tree did not compile at that moment):

```
 ✓ |harness-client| src/app/plugins/browser-panel.registration.spec.ts > browser panel registration > registers the panel with the session, the server and the token of the host 12ms
 ✓ |harness-client| ../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts > DcfHarnessBrowserChromeInstallComponent > [C69] offers the download and the manual commands, and requests nothing by itself 134ms
 ✓ |harness-client| ../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts > DcfHarnessBrowserChromeInstallComponent > [C69] follows the install and reports ready once 33ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > renders the toolbar, address pill and canvas with accessible names and theme classes 189ms
 ✓ |harness-client| ../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts > DcfHarnessBrowserChromeInstallComponent > shows a failure as an alert, with a retry 67ms
 ✓ |harness-client| ../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts > DcfHarnessBrowserChromeInstallComponent > leaves the libraries command to the user and waits for a new check 49ms
 ✓ |harness-client| ../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts > DcfHarnessBrowserChromeInstallComponent > says that there is nothing to download, and keeps the manual commands 16ms
 ✓ |harness-client| ../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts > DcfHarnessBrowserChromeInstallComponent > copies a command and says so only when it worked 29ms
 ✓ |harness-client| ../../plugins/browser/src/ui/components/harness-browser-chrome-install/harness-browser-chrome-install.component.spec.ts > DcfHarnessBrowserChromeInstallComponent > names its section, follows the dark palette and releases the feed 25ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > does not ship fake data as default behaviour and never shows a no-session restriction 115ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > works without a session: toolbar and address bar stay enabled and navigation sends commands 92ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > reports the backend unavailable state without a session when the feed route is missing 111ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > uses the opt-in dev fixture with canned tabs and a static frame 181ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > sends an open command on connect and follows state and tab events 146ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > applies the client URL policy on navigate and reports refusals 83ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > toggles the free-size preview bar and sends resized dimensions 117ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > renders dialog, auth, select and permission ask overlays and answers them 116ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > opens the permissions modal, shows the 13 rows, applies changes and restores focus on Escape 186ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > annotates duplicate rows and disables rows on an insecure origin 143ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > sends canvas pointer, key, paste and composition input commands 79ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > forwards non-passive wheel input from the canvas 76ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > reacts to later feed and initialUrl changes and closes the replaced feed 130ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > shows blocked notices and retries a lost connection with backoff 303ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > [C69] offers the download when the server has no browser and opens the view again once it is ready 115ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > keeps the libraries command when the browser still does not open after a new check 212ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > says when the limit of views is reached, and stops saying it once a page shows 93ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > stops with its own notice when the server refuses the token 99ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > gives each panel a view of its own 33ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > maps url-blocked loopback and link-local reasons to the loopback notice 108ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > reacts to the dark palette media signal and toggles inspection 116ms
 ✓ |harness-client| ../../plugins/browser/src/ui/browser-panel.component.spec.ts > BrowserPanelComponent > avoids focusable aria-hidden nodes and dangling associations 193ms
      Tests  31 passed (31)
```

The unfiltered `ng test harness-client --list-tests` lists the nine specs of the plugin.

### Changed files

- `./`: `.gitignore`, `PARITY.md`, `package-lock.json`
- `plugins/browser/`: `AGENTS.md`, `NOTICE`, `README.md`, `package.json`
- `plugins/browser/src/backend/`: `bundle.ts`, `config.ts`, `index.ts`, `platform.ts`
- `plugins/browser/src/backend/browser/`: `browser-access.ts`, `browser-observation.ts`, `chrome-probe.ts`, `dom-utils.ts`, `driver.ts`, `extraction-guide.ts`, `identity.ts`, `manager.ts`, `output-limiter.ts`, `page-state.ts`, `page-tools.ts`, `playwright-driver.ts`, `runtime.ts`, `verification.ts`, `window-fit.ts`
- `plugins/browser/src/backend/browser/operations/`: `index.ts`, `interactions.ts`, `navigation.ts`, `observe.ts`, `script.ts`, `scroll.ts`, `start.ts`, `tabs.ts`, `wait.ts`
- `plugins/browser/src/backend/cdp/`: `client.ts`, `commands.ts`, `oopif-manager.ts`
- `plugins/browser/src/backend/dom/`: `exploration.ts`, `service.ts`, `settle-monitor.ts`, `tool-markers.ts`
- `plugins/browser/src/backend/dom/markdown/`: `ai-text.ts`, `pruner.ts`, `renderer.ts`
- `plugins/browser/src/backend/dom/serializer/`: `renderer.ts`
- `plugins/browser/src/backend/dom/snapshot/`: `lookup.ts`
- `plugins/browser/src/backend/dom/tree/`: `attributes.ts`, `ax-fetch.ts`, `builder.ts`, `clickable-detector.ts`, `diff.ts`, `highlight.ts`, `inline-merger.ts`, `pruner.ts`, `render-info.ts`, `scroll-container.ts`, `visibility.ts`, `visual-element.ts`, `xpath.ts`
- `plugins/browser/src/backend/dom/types/`: `ax.ts`, `cdp.ts`, `dom-node.ts`, `snapshot.ts`
- `plugins/browser/src/backend/dom/utils/`: `index.ts`
- `plugins/browser/src/backend/http/`: `BrowserController.ts`
- `plugins/browser/src/backend/install/`: `installer.ts`, `playwright-installer.ts`, `privilege-runner.ts`
- `plugins/browser/src/backend/memory/`: `evidence.ts`, `recall.ts`
- `plugins/browser/src/backend/screencast/`: `core.ts`, `design-runtime.ts`, `page-scripts.ts`, `permissions.ts`, `registry.ts`, `sse-sink.ts`, `view-permissions.ts`, `view.ts`
- `plugins/browser/src/backend/services/`: `BrowserInstallService.ts`, `BrowserRecallService.ts`, `BrowserRuntimeService.ts`, `BrowserSettingsService.ts`, `BrowserViewRegistryService.ts`, `ChromeResolverService.ts`
- `plugins/browser/src/backend/tools/`: `browser-recall.tool.ts`, `browser-tool.ts`, `register.ts`, `schemas.ts`
- `plugins/browser/src/shared/`: `constants.ts`, `errors.ts`, `index.ts`, `protocol.ts`, `view-source.ts`
- `plugins/browser/src/ui/`: `browser-feed.ts`, `browser-panel.component.html`, `browser-panel.component.spec.ts`, `browser-panel.component.ts`, `index.ts`, `theme.ts`
- `plugins/browser/src/ui/components/harness-browser-chrome-install/`: `README.md`, `harness-browser-chrome-install.component.html`, `harness-browser-chrome-install.component.scss`, `harness-browser-chrome-install.component.spec.ts`, `harness-browser-chrome-install.component.ts`, `theme.ts`
- `plugins/browser/src/ui/helpers/`: `feed.spec.ts`, `install-flow.spec.ts`, `install-flow.ts`
- `plugins/browser/src/ui/transport/`: `browser-install-feed.ts`
- `src/frontend/`: `angular.json`, `tsconfig.spec.json`
- `src/frontend/src/assets/i18n/`: `en.json`, `pt.json`
- `tests/integration/server/`: `browser-plugin-boot.test.ts`, `browser-plugin-install.test.ts`, `browser-plugin-real-chrome.test.ts`, `browser-plugin-real-install.test.ts`, `browser-plugin-restart.test.ts`, `browser-plugin-support.ts`, `browser-plugin-view.test.ts`
- `tests/unit/plugins/browser/`: `docs.test.ts`, `install.test.ts`, `platform.test.ts`, `structure.test.ts`, `texts.test.ts`
- `tests/unit/plugins/browser/backend/`: `bundle.test.ts`, `chrome-resolver.test.ts`, `fakes.ts`, `runtime.test.ts`, `tools.test.ts`, `views.test.ts`
- `tests/unit/plugins/browser/backend/fixtures/`: `shop-page.json`
- `workdocs/ai/specs/features/browser-backend/`: `REPORT.md`, `checks.md`, `plan.md`
- `workdocs/ai/specs/features/browser-backend/evidence/`: `BASELINE.md`, `DSH-MAP.md`

## Evidence index

- `evidence/DSH-MAP.md` — dsh file:function → decaf map, divergences D1–D13, not-ported list.
- `evidence/CHROMIUM-CONTROL-CONTEXT.md` — driver options facts.
- `evidence/INSTALLER-CONTEXT.md` — playwright-core@1.65.0 installer/registry/CLI facts, dsh chrome-install facts, verified vs unverified manual commands.
- `evidence/PROPOSALS.md` — P1/P2/P3 proposals from the one fix-proposal subagent.
- `evidence/BASELINE.md`, `evidence/baseline-raw.log` — baseline gates and raw output.
- `evidence/ui/`: pictures of the no-chrome screen in the running app.
