# The side panel becomes a plugin, step A: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint tests/unit/structure`
Run structure: `npx vitest run tests/unit/structure tests/unit/module-singletons.test.ts tests/unit/test-runner-partition.test.ts --reporter=verbose`
Run screen: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/side-panel/src/ui/**/*.spec.ts'`
Run old: `NO_COLOR=1 npm run test:frontend -- '../ui/harness/right-panel/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/side-panel/plan.md`

The commands run from the root of the repository. The application does not compile the copy, so the run `screen` is its type check too.

16 checks in 4 slices · 2 one-way doors · 0 open that block

## Checks

### S1 - the plugin exists and nobody uses it

**C1** - The plugin follows every structure rule, with no row in the table of pending work (AC 1)
Proof: run structure | ✓ plugin-structure.test.ts every plugin of the folder follows the rules

**C2** - The generated list has the 17 plugins of today; the references are the dummy and the side panel (AC 2)
Proof: run structure | ✓ plugin-list.test.ts holds the plugins that have src/ui/plugin.ts

**C3** - No file of `src`, `bin` or another plugin names the package or its folder (AC 3)
Proof: `bash -c '! git grep -nE "harness-side-panel|plugins/side-panel" -- src bin plugins ":!plugins/side-panel"'`

**C4** - The old panel is the same as at the base commit (AC 3)
Proof: `git diff --quiet 4c2ea21e9194855e6703c12f88047f701131ef78 HEAD -- src/ui/harness/right-panel`

**C5** - The lock file holds the workspace, equal to its manifest (AC 4)
Proof: `node workdocs/ai/specs/features/side-panel/evidence/lock.mjs --check`

**C6** - The module map of `AGENTS.md` names the 37 folders of `plugins/` (AC 1)
Proof: run structure | ✓ agents-module-map.test.ts C7 AGENTS module map lists src/ui and every plugins directory

**C7** - The server side of the plugin compiles and the whole plugin passes the lint (AC 1)
Proof: `bash -c 'npx tsc -p plugins/side-panel/tsconfig.json --noEmit && npx eslint plugins/side-panel'`

### S2 - the copy does what the panel does

**C8** - The 38 titles of the old specs are all in the copy (AC 5)
Proof: `bash workdocs/ai/specs/features/side-panel/evidence/titles.sh 4c2ea21e9194855e6703c12f88047f701131ef78`

**C9** - They pass: tabs, sessions, requests, inputs, Ctrl+P, plugin off, hooks, split tree, drafts; and the old ones still pass (AC 5)
Proof: run screen | ✓ tabs.component.spec.ts [C35] opens the requested entry tab
Proof: run screen | ✓ tabs.component.spec.ts [C41] Mod+P listener is removed when the panel is destroyed
Proof: run screen | ✓ tabs.hooks.spec.ts keeps one guest tab per key in each session panel
Proof: run screen | ✓ split-tree.spec.ts [C86]
Proof: run screen | ✓ state.service.spec.ts gives the first message the tabs
Proof: run old | ✓ harness-right-panel.component.spec.ts [C35] opens the requested entry tab

**C10** - `shell.ts` and what it reaches import no component, and `registry.ts` has only a type of `@harness/ui` (AC 6)
Proof: `bash -c '! grep -nE "components/|harness-core/ui\"" plugins/side-panel/src/ui/{shell,plugin,registry}.ts plugins/side-panel/src/ui/services/state.service.ts && ! grep -nE "^import \{.*@harness/ui" plugins/side-panel/src/ui/registry.ts'`

**C11** - The exception of the empty state names only the template of the copy (AC 1)
Proof: run structure | ✓ settings-empty-state.test.ts never use the library one

### S3 - any page can show it

**C12** - No file of the plugin, specs included, names `WorkspaceService` (AC 7)
Proof: `bash -c '! git grep -n WorkspaceService -- plugins/side-panel/src'`

**C13** - With a tab in the draft of `w1`, a page with session `p1`, folder `/project` and no workspace comes: the key is `p1` and the tab stays in `draft:w1`; it leaves: the key is `draft:w1` (AC 8, AC 9, door 1)
Proof: run screen | ✓ state.service.spec.ts follows a page with no workspace

**C16** - A tab opened in a page with folder `/project` and no workspace still gives its content `/project` and no workspace after the Workspace (`w1`, `/repo`) is back on screen (AC 9)
Proof: run screen | ✓ tabs.hooks.spec.ts a tab of a page with no workspace keeps its folder

### S4 - the shared menu

**C14** - A row acts on the tab right clicked, chosen after the menu closed: an entry of the plugin, Close, Close others and Close all (AC 10, AC 11)
Proof: run screen | ✓ tabs.hooks.spec.ts opens a tab per pick
Proof: run screen | ✓ tabs.hooks.spec.ts asks every tab of Close all
Proof: run screen | ✓ tabs.hooks.spec.ts Close of the menu closes the tab right clicked

**C15** - No menu written by hand is left in the plugin (AC 10)
Proof: `bash -c '! git grep -nE "role=\"menu|menuItem\b" -- plugins/side-panel/src && git grep -q "ngx-decaf-harness-menu" -- plugins/side-panel/src/ui/components/tabs/tabs.component.html'`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| who could load it (3) | generated list C2 · server and `mmpm`, by the mark `reference` C1, C2 · an import C3 | - |
| old spec files copied (4) | component C8, C9 · hooks C8, C9 · state C8, C9 · split tree C8, C9 | - |
| page of door 1 (5 members) | session C13 · draft id C9 · workspace C9, C13 · folder C9, C16 · list of sessions C9 | - |
| rows of the menu (4) | plugin entry C14 · Close others C14 · Close all C14 · Close C14 | - |
| doors (2) | 1 C13 · 2 C1, C2 | - |

## Swept

- validation: n/a - no input from outside
- failure modes: C9 - a content that fails to load shows Retry
- idempotency: C9 - a request is served once, also after the panel is mounted again
- authorization: n/a - no route
- concurrency: C9 - an answer to a close that comes late removes only its tab
- data lifecycle: C9 - tabs live in the memory of the page, 50 workspaces kept
- dependency failure: C9 - a plugin that is off
- state transitions: C13, C16 - page to page, draft to session
- observability: n/a - nothing is logged today

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** nothing on a screen in step A: no page mounts the copy
