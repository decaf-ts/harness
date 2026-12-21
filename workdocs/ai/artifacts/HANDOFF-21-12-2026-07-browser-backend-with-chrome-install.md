---
generated_at: 2026-12-21T23:07:20Z
author: claude/opus-5.5
session: harness-organisation-2026-12-21
goal: "browser backend with chrome install"
---

# Handoff — 2026-12-21

> A fresh agent reads this to continue the work.
> Do not duplicate artifacts (PRDs, plans, ADRs, commits, diffs).
> Reference them by path or URL.

## Goal of next session

Implement the browser plugin backend, including Chrome discovery and the in-app Chrome
install, by executing the approved spec `workdocs/ai/specs/features/browser-backend/`
(`plan.md` + `checks.md`, slices S1 to S10). Runs in parallel with
`HANDOFF-21-12-2026-06-terminal-plugin-owned-ui-pilot.md` (disjoint files: do not touch
`plugins/terminal/**`, `src/ui/terminal/**` or the terminal aliases).

## State of play

_Git context (auto-included from config)._

- Branch: `master`
- Last commit: `32ed82c DECAF-895 docs: make plugins own their UI and realign the open specs`
- Dirty files at handoff time: the home "New workspace" button work (`AppRoutes.ts`,
  `pages/home/HomePageModel.ts`, `pages/workspaces/`, `src/ui/harness/public-api.ts`,
  `harness-workspaces-page.component.ts`, `src/ui/harness/workspaces/harness-new-workspace-button/`)
  is **uncommitted and on hold** for the owner. Do not commit or revert it.

- Done: the spec only. It is approved (`plan.md` lines 5-7, amendments of 2026-12-18) and its
  checks are frozen, but **no source was ever written**: `checks.md` Handoff says "plan and checks
  frozen at base `c8730ab`; amended 2026-12-18 at base `4204e5e`; no source file edited", and
  `REPORT.md` is the planner's report (Decision P2, slices), not a delivery. There is no lost
  worktree: the disk and `git log --all` were searched on 2026-12-21; the backend is still the
  8-line stub `plugins/browser/src/backend/index.ts`. Start from the spec, at the current base.
- Design in the spec (read it, do not re-derive): driver seam with a `playwright-core` adapter
  (`REPORT.md` Decision P2); Chrome resolution order in `plan.md` S1 criterion 6 and step 8:
  `BROWSER__EXECUTABLE_PATH` -> `externals` download (`<harness home>/externals/chromium/<platform>-<arch>/<version>/`)
  -> settings `chromePath` -> `CHROME_PATH` -> per-OS system paths -> Playwright cache -> none.
  So yes: a system browser binary or the Playwright-downloaded Chromium are both used, and the
  Download button (Chrome for Testing from the playwright-core registry, no admin; Linux system
  libraries through `pkexec`, fallback to showing the command) only matters when none resolves.
- **Discovery is a product requirement on the end user's machine, not on the dev box**
  (owner, 2026-12-21). The spec's system-path list (S1 criterion 6, S9 criteria 46-47) is too
  narrow: it names Google Chrome only (`/usr/bin/google-chrome`,
  `C:\Program Files\Google\Chrome\Application\chrome.exe`,
  `/Applications/Google Chrome.app/...`). Amend the spec first (spec-lean amend, owner review),
  then build. Discovery must search every common Chromium-family install on each OS, without a
  shell, record each candidate in `searched`, and verify a candidate before choosing it (it must
  exist, be executable, and launch for CDP; a candidate that fails falls through to the next):
  - linux: `PATH` lookup (in code, no shell) of `google-chrome`, `google-chrome-stable`,
    `google-chrome-beta`, `chromium`, `chromium-browser`, `microsoft-edge`,
    `microsoft-edge-stable`, `brave-browser`; fixed paths `/usr/bin/*`, `/usr/local/bin/*`,
    `/opt/google/chrome/chrome`, `/opt/microsoft/msedge/msedge`, `/opt/brave.com/brave/brave`;
    snap `/snap/bin/chromium` (often fails under CDP because of confinement: keep it, but rely
    on the launch check to fall through); flatpak exports
    `/var/lib/flatpak/exports/bin/{com.google.Chrome,org.chromium.Chromium,com.microsoft.Edge,com.brave.Browser}`
    and `~/.local/share/flatpak/exports/bin/...` (launched through the export wrapper).
  - darwin: `/Applications` and `~/Applications` for `Google Chrome.app`, `Google Chrome Canary.app`,
    `Chromium.app`, `Microsoft Edge.app`, `Brave Browser.app` (`Contents/MacOS/<name>`).
  - win32: `%ProgramFiles%`, `%ProgramFiles(x86)%` and `%LOCALAPPDATA%` for
    `Google\Chrome\Application\chrome.exe`, `Microsoft\Edge\Application\msedge.exe`,
    `BraveSoftware\Brave-Browser\Application\brave.exe`, `Chromium\Application\chrome.exe`;
    optionally the `App Paths` registry key read without a shell.
  - Playwright cache per OS: `PLAYWRIGHT_BROWSERS_PATH` when set, else
    `~/.cache/ms-playwright` (linux), `~/Library/Caches/ms-playwright` (darwin),
    `%LOCALAPPDATA%\ms-playwright` (win32); pick an installed `chromium-<rev>` with its
    `INSTALLATION_COMPLETE` marker, newest first.
  - Order between families (Chrome before Edge/Brave/Chromium, or user preference in settings) is
    for the owner to confirm in the amendment.
- Dev box (only to test the above, never as the target): has Google Chrome 158 in
  `/usr/bin/google-chrome`, snap Chromium 159, Edge 148, and Playwright cache revisions
  1228/1234/1254/1255 under `~/.cache/ms-playwright`; `playwright-core` 1.65.0 resolves from the
  root `node_modules` (why P2 needs no new install; the spec still declares it in
  `plugins/browser/package.json`). Tests must use fixtures for every OS, not this machine.
- Placement rule (owner, 2026-12-21): the browser plugin owns its UI. `BrowserPanelComponent`
  stays where it is (`plugins/browser/src/ui/browser-panel.component.ts`); new browser components
  go to `plugins/browser/src/ui/components/<name>/` as `DcfHarnessBrowser<Name>Component`. The
  "Owner decision needed" note at `workdocs/ai/specs/features/browser-backend/plan.md:274-276` is
  answered by this rule and is stale.
- Known gaps found on 2026-12-21:
  - `plugins/browser/src/ui/**/*.spec.ts` run in no runner (`plugins/browser/jest.config.cjs`
    matches `/tests/...`; root `jest.config.cjs:40` matches only `tests/**` and
    `src/frontend/src/**`; `src/frontend/tsconfig.spec.json` includes no plugin path). Any check
    that relies on the panel specs must first make them run and show their names in the output.
  - The permissions modal planned by the older `workdocs/ai/specs/browser-plugin/plan.md` (B9)
    already exists inline at `plugins/browser/src/ui/browser-panel.component.html:400-410`.
  - Repo-wide `npm run lint` was red at the spec base (`REPORT.md` decision flag on the scoped
    lint gate `npx eslint plugins/browser`).
- In flight: nothing.
- Blocked: nothing.

## Open decisions

- Amend the spec's discovery (S1 criterion 6, S9 criteria 46-47) to the broad per-OS list in
  State of play, with the launch check and fall-through; owner reviews the amendment before the
  build. Decide the family order (recommended: explicit env/settings, externals, Google Chrome,
  Chromium, Edge, Brave, Playwright cache) and whether settings expose a preferred browser.
- A system browser wins over the Playwright cache build pinned by the spec; that matches the spec
  ("an installed system Chrome is reported as `system` and requires no download"). Confirm only
  if a pinned build is required for determinism.
- Run as one implementer, slices in order S1..S10, one slice per commit (`REPORT.md`
  Throughput), or split: the spec says sequential because the slices share files.

## Skills to use

- `spec-lean` — the spec is a spec-lean `plan.md` + `checks.md`; build mode and the independent
  verifier follow it.
- `harness-plugin` — backend bundle, controllers, tools, `ctx.effect` registration, build:plugins.
- `harness-ui-components` — only for the panel edits (no-Chrome notice, Download, progress).
- `typescript` — driver seam and playwright-core adapter types.
- `decaf-angular-testing` — panel spec changes and making plugin UI specs run.

## Artifacts

- Spec: `workdocs/ai/specs/features/browser-backend/plan.md`, `checks.md`, `REPORT.md`,
  `evidence/` (`DSH-MAP.md`, `CHROMIUM-CONTROL-CONTEXT.md`, `INSTALLER-CONTEXT.md`,
  `PROPOSALS.md`, `BASELINE.md`)
- Superseded B1-B7 of the older plan: `workdocs/ai/specs/browser-plugin/plan.md` (status block)
- Plugin today: `plugins/browser/` (`AGENTS.md`, `README.md`, `src/ui`, `src/shared`, stub `src/backend`)
- Frontend wiring: `src/frontend/src/app/plugins/browser-panel.registration.ts`,
  `src/frontend/src/app/plugins/tsconfig.browser-app.json`, `src/frontend/src/app/plugins/browser-ui.d.ts`
- Upstream reference (read-only): `/home/demerson/development/saaskit/harness/upstream` (dsh `skt-browser`)
- Parallel work: `workdocs/ai/artifacts/HANDOFF-21-12-2026-06-terminal-plugin-owned-ui-pilot.md`

---

_Inspired by Matt Pocock's handoff (MIT). See README for full credit._
