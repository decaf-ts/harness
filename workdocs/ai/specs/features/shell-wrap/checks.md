# The harness wraps the shell of the library: checks

Build: `npx tsc -p plugins/core/tsconfig.json --noEmit`; `(cd src/frontend && npx ngc -p tsconfig.app.json --noEmit)`; `npx eslint src/frontend/src/app src/ui/stories src/ui/harness/workspaces/harness-workspace-sidebar src/ui/harness/settings plugins/core/src`
Run shell: `NO_COLOR=1 npm run test:frontend -- 'src/app/components/shell/**/*.spec.ts' 'src/app/services/page-slots.contract.spec.ts' '../ui/stories/pages/mock-app.spec.ts'`
Run settings: `npx vitest run tests/unit/plugins/core/general-settings.test.ts tests/unit/plugins/required-fields.test.ts --reporter=verbose`
Run all: `NO_COLOR=1 npm run test:frontend`
Plan: `workdocs/ai/specs/features/shell-wrap/plan.md`

The commands run from the root of the repository.

16 checks in 4 slices · 0 one-way doors · 0 open that block

## Checks

### S1 - one shell

**C1** - No file of the copy is left, and nothing names what left with it (AC 1)
Proof: `bash -c 'cd src/frontend/src/app && test ! -e components/shell/ShellModel.ts && test ! -e components/shell/header && test ! -e components/shell/store/sidebar-state.ts && ! grep -rnE "ion-split-pane|ngx-decaf-imenu|headerEnabled|layoutInstant|setHeader\(|harness\.shell-sidebar|logoutEvent" --include=*.ts --include=*.html --exclude=*.spec.ts components/shell/root-shell.component.html components/menu-footer services app.component.ts app.component.html'`

**C2** - The menu and our grid are inside the split pane of the library, and there is one header, for small screens only (AC 1)
Proof: run shell | ✓ root-shell.component.spec.ts renders the library imenu next to the content column inside ion-split-pane
Proof: run shell | ✓ root-shell.component.spec.ts leaves the header to the library, on small screens only
Proof: run shell | ✓ root-shell.component.spec.ts draws the menu after the first navigation

**C3** - The regions behave as before (AC 2)
Proof: run shell | ✓ root-shell.component.spec.ts projects every slot into its region component
Proof: run shell | ✓ root-shell.component.spec.ts opens and closes right with the toggle of the top bar
Proof: run shell | ✓ root-shell.component.spec.ts toggles the footer from the top region
Proof: run shell | ✓ root-shell.component.spec.ts [C36] opens the narrow drawer at 768 px
Proof: run shell | ✓ root-shell.component.spec.ts C41 Mod+P
Proof: run shell | ✓ root-shell.component.spec.ts writes layout changes back to the store

**C4** - In the real application: more than 5 sections in Settings, the routes on Home, the conversations in the Workspace and no item there, one footer, and the menu open at the end (AC 3, AC 5)
Proof: run shell | ✓ mock-app.spec.ts keeps the menu open from Settings to the Workspace

**C5** - The actions come before the left part, both in the `nav`; the rail keeps Home and drops the left part (AC 3, AC 4)
Proof: run shell | ✓ root-shell.component.spec.ts draws the actions row and the left part in the middle of the menu

### S2 - open or collapsed

**C6** - The button of the library changes and stores the state; hover, focus and leaving change nothing (AC 5)
Proof: run shell | ✓ root-shell.component.spec.ts starts open and switches between the two states
Proof: run shell | ✓ root-shell.component.spec.ts keeps the collapsed rail collapsed on hover
Proof: run shell | ✓ root-shell.component.spec.ts keeps the open menu open when the pointer

**C7** - A stored rail is drawn as a rail on a reload, when the menu comes back and after the drawer, in the service and in the menu (AC 6)
Proof: run shell | ✓ root-shell.component.spec.ts draws the stored rail on a reload
Proof: run shell | ✓ root-shell.component.spec.ts returns from the drawer to the state of before (rail)
Proof: run shell | ✓ root-shell.component.spec.ts applies the stored rail when the window grows

**C8** - `hidden`: no menu on `/workspace/w1` and `/workspace/w2`, a menu on `/home`, none on `/login`; the logo opens it and it stays; small screens get the drawer (AC 7, AC 8)
Proof: run shell | ✓ root-shell.component.spec.ts applies the "hidden" setting to the Workspace only
Proof: run shell | ✓ root-shell.component.spec.ts shows the logo of the hidden sidebar as the first item
Proof: run shell | ✓ root-shell.component.spec.ts opens the small-screen drawer expanded and without the collapse button when the menu was collapsed (hidden mode)

### S3 - the setting "Side menu"

**C12** - `open`, `hover` and `button` apply at once, with no reload: glass only in `hover`, no button in `open`, open by the pointer in `hover`; back in `button` the stored rail, and the stored open menu, return (AC 9, AC 10)
Proof: run shell | ✓ root-shell.component.spec.ts follows the "Side menu" setting at once

**C13** - `hidden` in the Workspace: nothing drawn in `button` and `hover`, and the logo opens it; the menu drawn in `open` (AC 12)
Proof: run shell | ✓ root-shell.component.spec.ts hides a collapsed menu in the Workspace, side menu "button"
Proof: run shell | ✓ root-shell.component.spec.ts hides a collapsed menu in the Workspace, side menu "hover"
Proof: run shell | ✓ root-shell.component.spec.ts hides a collapsed menu in the Workspace, side menu "open"

**C14** - The default is `button`, also for a row saved without the field; `left` is refused with 400 and names `sideMenu` (AC 11)
Proof: run settings | ✓ general-settings.test.ts fills what is missing
Proof: run settings | ✓ general-settings.test.ts a row saved by an earlier version
Proof: run settings | ✓ general-settings.test.ts refuses sideMenu = left

**C15** - The field is in the form, in the first tab, with its texts in English and Portuguese (AC 9)
Proof: `bash -c 'grep -q "\"language\", \"sideMenu\"" plugins/core/src/ui/helpers/settings-tabs.ts && for l in en pt; do node -e "const o=require(process.argv[1]).settings.preferences.sideMenu;if(!o.label||!o.description||[\"button\",\"hover\",\"open\"].some(k=>!o.options[k]))process.exit(1)" ./src/frontend/src/assets/i18n/$l.json || exit 1; done'`

**C16** - The build of the library has the fix of the stored rail, and no work-around is left here (AC 6)
Proof: `bash -c 'grep -q "chosen = this.imenuService.applyChosenMenuState()" angular-lib/fesm2022/decaf-ts-for-angular.mjs && ! grep -q "ion-menu:not" src/frontend/src/app/components/shell/root-shell.component.ts'`

### S4 - nothing more than asked

**C9** - There are two commits, and they touch none of the files kept out, and no style file (AC 13)
Proof: `bash -c 'l=$(git log --format=%h -i --grep="^DECAF-895 refactor(shell): wrap the shell of the library" --grep="^DECAF-895 docs(shell): one shell"); test $(echo "$l" | wc -w) -ge 2 || exit 1; for c in $l; do ! git show --name-only --format= $c | grep -E "menu\.css|global\.scss|harness/right-panel/|sessions-list/|\.s?css$" | grep -v "shell/header/header.component.scss" || exit 1; done'`

**C10** - The whole front-end suite passes (AC 2)
Proof: run all | Test Files passed

**C11** - The look of the three pages (AC 1, AC 3)
Proof: walk - the owner follows the table of `REPORT.md`; no agent opens a browser

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| middle of the menu (3 pages) | Home C4 · Settings C4 · Workspace C4, C5 | - |
| first navigation (2) | ends C4 · stopped C2 | - |
| states of the menu (4) | open C6 · rail C5, C6, C7 · hidden C8 · drawer C7, C8 | - |
| values of the setting (3) | `button` C12, C13 · `hover` C12, C13 · `open` C12, C13 | - |
| ways a stored rail is drawn (3) | reload C7 · menu comes back C7 · window grows C7 | - |
| routes and the `hidden` setting (3) | Workspace C8 · Home C8 · login C8 | - |
| regions (6) | top C3 · main C3 · bottom C3 · footer C3 · right C3 · absolute C3 | - |

## Swept

- validation: C14
- failure modes: existing - unreadable storage gives an open menu (`NgxMenuService`)
- idempotency: n/a - no request
- authorization: C8 - sign out keeps its two steps, now in the footer; no route changes
- concurrency: C4 - the library drops a menu build older than the last one
- data lifecycle: C6, C7, C14 - one key of the browser, written only by the button and the logo; one field in the row
- dependency failure: n/a - the plugins that are off do not change the shell
- state transitions: C6, C7, C8, C12
- observability: n/a - nothing is logged today

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** by the owner, table of `REPORT.md`
