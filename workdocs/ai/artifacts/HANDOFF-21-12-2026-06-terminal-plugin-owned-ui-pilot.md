---
generated_at: 2026-12-21T23:07:17Z
author: claude/opus-5.5
session: harness-organisation-2026-12-21
goal: "terminal plugin-owned UI pilot"
---

# Handoff — 2026-12-21

> A fresh agent reads this to continue the work.
> Do not duplicate artifacts (PRDs, plans, ADRs, commits, diffs).
> Reference them by path or URL.

## Goal of next session

Apply the agreed plugin-owned UI structure to the **terminal** first (pilot): move the terminal
UI from `src/ui/terminal/` into `plugins/terminal/src/ui/` so `@decaf-ts/harness-terminal` owns
`src/shared` + `src/backend` + `src/ui`, the app imports it as `@decaf-ts/harness-terminal/ui`,
and nothing in the app's behaviour changes. Runs in parallel with
`HANDOFF-21-12-2026-07-browser-backend-with-chrome-install.md` (disjoint files: do not touch
`plugins/browser/**`).

## State of play

_Git context (auto-included from config)._

- Branch: `master`
- Last commit: `32ed82c DECAF-895 docs: make plugins own their UI and realign the open specs`
- Dirty files at handoff time: the home "New workspace" button work (`AppRoutes.ts`,
  `pages/home/HomePageModel.ts`, `pages/workspaces/`, `src/ui/harness/public-api.ts`,
  `harness-workspaces-page.component.ts`, `src/ui/harness/workspaces/harness-new-workspace-button/`)
  is **uncommitted and on hold** waiting for the owner (see Open decisions). Do not commit or
  revert it; leave it out of this work. `src/ui/harness/public-api.ts` is touched by it: if you
  must edit that file, keep its hunk.

- Done (decisions and docs, all committed):
  - Target design, terminal tree, import rules, dependency split, consumer cases:
    `workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` §2-§5 (§3 is the
    terminal pilot, with its 7 required changes in §3.5). Commit `95ad26e`.
  - Rules recorded: `workdocs/ai/skills/harness-ui-components/SKILL.md` (placement table, plugin
    tree, wiring through the browser pattern, Naming), `workdocs/ai/skills/harness-plugin/SKILL.md`,
    `workdocs/ai/project/instructions.md` Decisions, `AGENTS.md` Frontend hard rules. Commits
    `a97368b`, `32ed82c`.
  - Naming: new classes `DcfHarness<Name><Type>`; existing names are NOT renamed
    (`TICKET-21-12-2026-21`). So the moved `TerminalComponent` keeps its name.
- Facts verified in this session (re-check before relying on them):
  - Terminal UI today: `src/ui/terminal/` (`terminal.component.*`, `terminal-pty.client.ts`,
    `terminal-session.ts`, `theme.ts`, `xterm.stub.ts`, specs, README, `ng-package.json`,
    `public-api.ts`), alias `@harness/terminal` in `src/frontend/tsconfig.json`,
    `src/frontend/tsconfig.spec.json`, `src/frontend/src/app/plugins/tsconfig.browser-app.json`
    and `jest.config.cjs`. Consumer: `src/frontend/src/app/plugins/terminal-panel.registration.ts`.
  - `TerminalComponent` imports `TerminalEmulatorComponent` from `@decaf-ts/for-angular/terminal`
    (stays a library dependency) and implements no base directive / `IDecafComponent`
    (component audit, not in scope here).
  - `plugins/terminal/src/ui/index.ts` only re-exports `shared` models today; `plugins/terminal`
    `package.json` already exports `./ui` (tsc build, `lib/esm/ui`).
  - Root-level shims in `plugins/terminal/src` (`contracts.ts`, `errors.ts`, `config.ts`,
    `interactions.ts`, `http/`, `services/`, `tools/`, `models/`) duplicate `shared/`/`backend/`
    (`contracts.ts` is `export * from "./shared/contracts"`); analysis §3.5 item 5 removes them —
    check nothing imports them first.
  - `shared/config.ts` uses `LoggedEnvironment` (`@decaf-ts/logging`) and is server config:
    analysis §3.5 item 1 moves it to `backend/`.
  - Wiring precedent for a plugin `ui/` in the app: `plugins/browser` (path
    `"@decaf-ts/harness-browser/ui"` + `include` globs in `tsconfig.browser-app.json`, type shim
    `src/frontend/src/app/plugins/browser-ui.d.ts` mapped in `src/frontend/tsconfig.json`).
  - Known gap: specs under `plugins/*/src/ui/**` run in no runner today (root `jest.config.cjs:40`
    matches only `tests/**` and `src/frontend/src/**`; `src/frontend/tsconfig.spec.json` includes
    no plugin path). The moved terminal specs must actually run: wire the glob and confirm the
    spec names in the runner output.
- In flight: nothing.
- Blocked: nothing.

## Open decisions

- Transport token (analysis §3.5 item 4): add `TERMINAL_PTY_TRANSPORT` (`InjectionToken`) in
  `ui/transport/` with the interface in `shared/contracts.ts`, keeping the existing
  `transport` input as an override. Recommended: yes, keep the input for compatibility.
- ng-packagr build of `plugins/terminal/src/ui` (`./ui` served as FESM): in scope for the pilot or
  a follow-up? Recommended: follow-up; the pilot keeps the browser-style source wiring so the app
  behaviour can be proven first. Ask the owner if unsure.
- `@xterm/*` move from the root `package.json` to optional peers of the plugin (§3.5 item 7) and
  the peer-dependency split (§4.4): recommended in the pilot, guarded by a structure test (§5).
- Whether `@harness/terminal` stays as a deprecated alias for one change or is removed at once.
  Recommended: remove; only `terminal-panel.registration.ts` and specs import it.

## Skills to use

- `harness-ui-components` — placement table, plugin tree, wiring steps, naming.
- `harness-plugin` — plugin layout (`shared`/`backend`/`ui`), manifest, build:plugins.
- `decaf-angular-component` — component contract kept while moving (theme.ts, README, spec).
- `decaf-angular-testing` — make the moved specs run and the validation chain.
- `spec-lean` — if the owner wants the pilot as a spec before building (`AGENTS.md` asks specs for
  non-trivial work).

## Artifacts

- Analysis (design source): `workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md`
- Component audit: `workdocs/ai/reports/REPORT-21-12-2026-component-contract-audit.md`
  (scripts in `workdocs/ai/reports/scripts/`)
- Naming deferral: `workdocs/ai/artifacts/TICKET-21-12-2026-21-retroactive-dcfharness-rename-of-ui-comp.md`
- Parallel work: `workdocs/ai/artifacts/HANDOFF-21-12-2026-07-browser-backend-with-chrome-install.md`
- Upstream reference for terminal UI placement: `/home/demerson/development/saaskit/harness/upstream/packages/client/ui-sidebar-terminal`
  (read-only)
- Commits: `95ad26e`, `a97368b`, `1d27316`, `d0336e7`, `32ed82c`

---

_Inspired by Matt Pocock's handoff (MIT). See README for full credit._
