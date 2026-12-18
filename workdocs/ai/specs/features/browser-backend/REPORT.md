# Browser backend — flow report

**Base commit:** c8730abb57a36a3844ecb9be4ae5ecffe76ed0bd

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

`DECISION FLAGGED FOR REVIEW: install location = <externals>/chromium/<platform>-<arch>/<version>/ with externals defaulting to <HARNESS__HOME or ~/.decaf-harness>/externals (`resolveHarnessHome()` in `src/core/config.ts`, `BROWSER__EXTERNALS_DIR` override), git-ignored, discovery right after `BROWSER__EXECUTABLE_PATH`, newest installed version with marker and executable — owner correction: the downloaded Chromium goes to an `externals` folder inside the per-user harness home, not `BROWSER__DATA_DIR`; platform and version subfolders let several versions coexist; Playwright's `chromium-<revision>` directory sits inside the version folder.`

`DECISION FLAGGED FOR REVIEW: Linux deps step = after extraction, a missing shared library (`error while loading shared libraries`) enters state `installing-deps`; `platform` resolves the command from `/etc/os-release` (Debian/Ubuntu → `node node_modules/playwright-core/cli.js install-deps chromium`; Fedora/RHEL → `dnf install -y ...`; Arch → `pacman -S --needed --noconfirm ...`; unknown → Playwright `install-deps`), run through `IChromePrivilegeRunner` as `pkexec <argv>` with the exact command shown in the panel and a `sudo ...` manual fallback; decline (126), unavailable (ENOENT or 127) and failure keep the browser installed and reach `ready` with the matching `deps.status` — owner correction: the Download flow tries the root step itself through polkit (the harness never sees the password) instead of only printing a command; Playwright's own `install-deps` only supports apt-get (`coreBundle.js:33769-33815`), so dnf/pacman use the runtime-resolved package manager (package names unverified, recorded in `evidence/INSTALLER-CONTEXT.md`).`

`DECISION FLAGGED FOR REVIEW: macOS and Windows main path = portable Chrome for Testing archive extracted under `externals` with no administrator and no permission dialog; official Chrome installers (`.exe`, `.msi`, `.pkg`, `.dmg`) are never run in this spec and are recorded in `TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md` as an optional alternative — owner correction; `@puppeteer/browsers`/`install-deps` per-distro packages are not used.`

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
  panel no-chrome/Download/deps UI slice with en/pt copy — 64 ACs, 66 checks, 9 one-way doors,
  >100 files; still above the single-builder budget and requires sequential slices.

## Tokens

- planner: not available
- implementer: not available

## Evidence index

- `evidence/DSH-MAP.md` — dsh file:function → decaf map, divergences D1–D13, not-ported list.
- `evidence/CHROMIUM-CONTROL-CONTEXT.md` — driver options facts.
- `evidence/INSTALLER-CONTEXT.md` — playwright-core@1.65.0 installer/registry/CLI facts, dsh chrome-install facts, verified vs unverified manual commands.
- `evidence/PROPOSALS.md` — P1/P2/P3 proposals from the one fix-proposal subagent.
- `evidence/BASELINE.md`, `evidence/baseline-raw.log` — baseline gates and raw output.
