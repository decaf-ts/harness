---
generated_at: 2026-12-18T01:17:50Z
author: claude-code/claude-opus-5-5
session: def101b1-dbc4-476d-88d9-e99426a74090
goal: "root-shell frontend"
---

# Handoff — 2026-12-18

> A fresh agent reads this to continue the work.
> Do not duplicate artifacts (PRDs, plans, ADRs, commits, diffs).
> Reference them by path or URL.

## Goal of next session

Continue the decaf-style root shell of the harness Angular client in `src/frontend`
(the former `src/frontend2`, renamed by the owner; the old client is gone). Next
candidate work, none ordered yet: align the global CSS with the for-angular design,
the ng-template slot system for header/top/bottom/footer zones, and the workspaces
page in decaf style.

## State of play

Everything below is committed in `c252eed` ("DECAF-895 update", by the owner).

- **Root shell** — `src/frontend/src/components/root-shell/`.
  - `RootShellComponent extends DcfModelDirective<ShellModel>`, selector `app-root-shell`.
    It is a COPY of the for-angular `DcfShellComponent` (`ngx-decaf-shell`,
    `structure/shell`), not an extension of any shell. Owner rule: never extend a shell.
  - Regions are projected with `ng-content`: `[top]`, `[main]`/default, `[bottom]`,
    `[footer]`, `[sidebarRight]`, `[absolute]`. The left side is the lib `ngx-decaf-imenu`
    in `ion-split-pane`, the same as the lib shell.
  - Subfolders: absolute, bottom, footer, header, main, region-menu, resize-handle,
    sidebar-right, store, top, `types.ts`.
  - Store: `store/shell-layout.store.ts` (`defineStore`, persist key
    `harness.shell-layout.v1`). The footer is hidden by default.
  - The right sidebar supports dock, float ("move to new window" = a class that makes the
    sidebar absolute, resizable and movable), resize and expand.
  - `root-shell.component.spec.ts` is stale. Specs are deferred (TICKET-11).
- **Header** — `root-shell/header/`.
  - `ShellHeaderComponent extends DcfHeaderComponent`, selector `app-shell-header`, with
    its own html, `theme.ts` (`shellHeaderTheme`) and scss (`:host` only).
  - New models: `showFooterToggle` and `showRightToggle`. New inputs: the toggle labels,
    `footerControls`, `rightControls`, `footerPressed` and `rightExpanded`. New outputs:
    `footerToggleEvent` and `rightToggleEvent`.
  - Zones: `[left]`, `[main]`, `[right]`. The dark/light toggle is the inherited
    `showThemeButton`.
- **Home page**: the decaf type A page model. Owner rule: page models live in
  `src/app/pages/<Name>/`, not `src/app/models`; this overrides the skill.
  - `src/frontend/src/app/pages/home/HomePageModel.ts` renders
    `ngx-decaf-harness-workspaces-page` (`static ngxProviders = [HarnessWorkspacesPage]`).
    It has no tabs and no "new workspace" button, as the owner asked.
  - The route loader is in `src/frontend/src/app/AppRoutes.ts`.
  - The `workspaces` and `settings` routes still load `models/*PageModel`.
- **App config** — `src/frontend/src/app/app.config.ts`: `provideHttpClient` with
  `harnessApiBaseInterceptor`, and `HARNESS_UI_API_BASE` from `resolveHarnessApiBase()`.
- **Global CSS** — `src/frontend/src/styles.scss`. BUG-08 removed the unlayered Ionic CSS
  and `@decaf-ts/styles`. The file still diverges from the for-angular design: it keeps the
  deepseek `--dsw-*` layer from `theme/index` and body 14px, and has no `--dcf-*` variables.
- **Login**: `src/frontend/src/app/forms/LoginForm.ts` has one `token` field and no submit
  handler. Owner: "login aqui é configuração", not a problem now.
- **Dev server**: `npm run start2` serves on port 4220. It is not running now.
  - `node_modules/@decaf-ts/for-angular` is a symlink to the for-angular build
    (`../../angular-lib`). An `npm install` replaces it with a registry copy; the owner
    restores it.
  - After a symlink swap, restart `ng serve`: the esbuild resolution cache keeps the old
    path.
  - `prebundle.exclude` already lists `@decaf-ts/for-angular` in `angular.json`.
- **Leftovers**: `frontend2` is still written in `workdocs/ai/project/CONCERNS.md` and
  `workdocs/ai/project/TESTING.md`.
- **for-angular** (`/home/demerson/development/pdm/decaf/for-angular`, read-only from this
  repo; the owner edits it):
  - New Google-format `workdocs/ai/design/DESIGN.md`. `npx @google/design.md lint` reports
    0 errors and 33 orphaned-token warnings.
  - The old `design.md` (root) and `workdocs/ai/design.md` are stale: saaskit links,
    `.dark`, and old menu sizes. The owner is fixing those.
- **Verified** by delegate runs and scope-check:
  - `tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir src` exits 0.
  - jest bin tests: 25 passed.
  - Browser /home at 1440px and 768px, light and dark: zones, toggles, footer persistence
    and drawer work.
- **Not verified**: custom back button and `menuId` values, projected header
  `[left]`/`[main]`/`[right]` content, the locale switch, resize drag in the copied shell,
  and the menu footer slot.

## Open decisions

- **Slot mechanism.** The analysis recommends flat `ng-content` selectors for shell-level
  slots and ng-template slot directives for the left/main/right zones. Plugins would use a
  registry. Owner answers so far:
  - a nested shell is theory only;
  - toggles are models that the page controls;
  - `left` is empty by default, and the page or plugin fills it;
  - lazy loading is OK;
  - no rename: `left` and `sidebarLeft` both map to left.
  - Not implemented yet. See `workdocs/ai/analisys/root-shell-slot-projection.md`.
- **Global CSS.** Decide whether to drop the deepseek `--dsw-*` layer and body 14px in
  favour of the for-angular `--dcf-*` tokens and the new `DESIGN.md`. Offered to the owner,
  not ordered.
- **Styling rules.** The harness `AGENTS.md` frontend hard rules do not match the
  `decaf-angular-styling` skill, which is library-oriented and lives in `.claude/skills/`
  while AGENTS.md says `workdocs/ai/skills`. Align them, and add the for-angular
  `DESIGN.md` as required reading. Offered, not ordered.
- **Delegation.** The owner orchestrates through the `runner` skill with `claudep`.
  - The prompt goes in an ai-memory page (workspace `default`, project `decaf-ts-harness`).
  - Plan before you delegate.
  - Caveman mode full; explain only when asked.

## Skills to use

- `decaf-angular-consumer`: consumer-side rules and the gap workflow (library first).
- `decaf-angular-pages`: page models (type A) and routes. Page location is
  `src/app/pages/<Name>/` (owner override).
- `decaf-angular-styling`: Tailwind 4, OOCSS/utility-first, `theme.ts` maps,
  `.dcf-palette-dark`.
- `decaf-angular-component`: component structure and the `theme.ts` class map.
- `runner`: delegation to `claudep`. Read `references/claude-provider.md` before the first
  dispatch.

## Artifacts

- Commit `c252eed` (DECAF-895 update) has all of the shell, header, home and rename work.
- `workdocs/ai/analisys/root-shell-slot-projection.md`: the ng-content limits and the
  slot-system options.
- `workdocs/ai/artifacts/TICKET-17-12-2026-07-root-shell-narrow-viewport-has-no-left-navigation.md`
- `workdocs/ai/artifacts/TICKET-17-12-2026-10-sidebar-left-follow-menu-visibility-and-focus.md`
- `workdocs/ai/artifacts/TICKET-17-12-2026-11-frontend2-specs-technical-debt.md`
- `workdocs/ai/artifacts/TICKET-17-12-2026-12-frontend2-tsc-typecheck-fails-with-local.md`
- `workdocs/ai/artifacts/BUG-17-12-2026-04-frontend2-vitest-cannot-resolve-echarts.md`,
  `BUG-17-12-2026-05-...` and `BUG-17-12-2026-06-...` (frontend test and dev-server issues).
- for-angular: `/home/demerson/development/pdm/decaf/for-angular/workdocs/ai/design/DESIGN.md`
- for-angular: `workdocs/ai/artifacts/TICKET-17-12-2026-04-for-angular-dropdown-aria-gaps.md`
- Lib shell source to re-sync from: for-angular `src/lib/components/structure/shell/`.
