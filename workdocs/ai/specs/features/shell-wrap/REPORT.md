# Report: the harness wraps the shell of the library

**Base commit:** 21b2fd2c16d9026e97f1f8748493e799f0aa30e3

## Playbook

refactoring, spec route (more than 10 files). The owner approved the visible differences of the plan and asked for one setting more, "Side menu", for every page.

- **Pin:** `root-shell.component.spec.ts`, `root-shell.panel-state.spec.ts`, `page-slots.contract.spec.ts` and `mock-app.spec.ts`, green at the base commit. What each test becomes is below.
- **Target shape:** `## Shape` of the plan.
- **Subtraction:** `ShellModel.ts`, `header/`, `store/sidebar-state.ts`, the copy inside `root-shell` and its theme, the header and the instant layout of `MenuService`, the saved state of `PageSlotsService`,
  the second publication of the Settings menu, four inputs and one output of the footer that nobody could use, the work-around for the bug in the page stories.

## Decision

One shell for the three pages, changed in one commit. Rejected: two shells chosen by the route (the owner refused it, and moving the one router outlet between them loses the scroll of the cached pages).

## Tried before writing

The change was made in a copy of the repository outside the working tree; `evidence/wrap.patch` is the result. 573 lines in, 1,619 out (product code: 379 in, 1,470 out). The copy had, by hand, the fix the library has in its branch (`applyChosenMenuState` gives the choice back and `startOpenEffect` takes it).

| Tried | Result |
| --- | --- |
| type check of the application with its templates | exit 0 |
| lint of the folders touched | 0 errors |
| whole front-end suite, with the final patch | 449 files, 6,145 passed, 13 skipped |
| `tests/unit/plugins/core`, `required-fields`, `workspaces`, `plugins/core/tests`, `tests/unit/shared` | 11 files, 302 passed |
| the same shell specs with the library of today | 4 fail, all of the stored rail: they tell whether `angular-lib` has the fix |
| Workspace opened with the setting `hidden`: a stored rail with the setting read late, and nothing stored | ends hidden, and ends open; neither flips |
| `tests/unit/frontend`, `tests/unit/structure`, `tests/unit/plugins/workspaces`, first version of the patch | same result before and after; the copy had no git history, so some of them fail there both ways: run them in the real tree |

Not tried: a browser (the look is for the owner), and the whole new build of the library, only its fix. `tests/integration/plugins/model-settings.test.ts` needs the core plugin built, so it is not in the gates.

## The tests of the old shell

| Test of `root-shell.component.spec.ts` | Now |
| --- | --- |
| toggle of the right panel, toggle of the footer from the header | the same buttons, in the top bar, where they already were without the header |
| `renders the header when enabled` | one header, the library's, for small screens only |
| actions row below the logo row | actions row and left part in the `nav`, no items; the rail keeps the actions |
| drawer opens expanded, both modes | same, with the button of the library. The step "a page applies the stored choice in the drawer" is out: no page applies it any more |
| pin revealed on hover | out: the button is the library's and tested there |
| open menu stays open when the pointer leaves | same, from the open state (open and not pinned no longer exists) |
| logo of the hidden sidebar | same, and the menu stays open after it mounts |
| `hidden` only in the Workspace | same, plus a second workspace and `/login` |
| switch, drawer and stored rail of a page with a left part | same, on the state of the library, comparing the service with what is drawn |
| stored floating state; unpinned open menu on other pages | out: the state does not exist |
| (new) menu after the first navigation, also when a guard stops it | our code waits for that navigation |
| all others | unchanged |

In `mock-app.spec.ts`: one new test, Settings, Home and Workspace in one visit. It proves the menu configuration and the bug closed. In `root-shell.component.spec.ts`, two new: the setting, and `hidden` with each of its values. In `general-settings.test.ts` and `required-fields.test.ts`, the field in the existing lists.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: `hover` starts collapsed on each load, and its button pins the menu until the next load, vs following the stored choice — with a stored open menu, choosing `hover` would show no change.
2. DECISION FLAGGED FOR REVIEW: the header of small screens is the library's, and ours is deleted vs keeping ours — the library shell has no option to turn it off, so there would be two.
3. DECISION FLAGGED FOR REVIEW: `hover` or `open` show the default menu for an instant on a load vs waiting for the settings before drawing it — a slow or failed answer would leave the page with no menu.
4. DECISION FLAGGED FOR REVIEW: the choice stored under our old key is not carried over vs a migration — it costs one click, once.
5. DECISION FLAGGED FOR REVIEW: `className="z-auto"` on the library shell vs the layer Ionic gives the content — the dialogs drawn inside a page would pass behind the menu. It is a class input of the library, with no `!important`.
6. DECISION FLAGGED FOR REVIEW: a ready patch for the implementer vs a description — it is tested, and nobody writes the same thing twice.

## For the owner to look at

| Do | See |
| --- | --- |
| open Home | logo and button at the top, items, footer |
| Settings > General, "Side menu": each of the three | it changes at once: button; collapsed, opens over the page with glass; always open. Back to the button, the last choice returns |
| button, then reload | rail with icons; still a rail after the reload |
| Settings, then Workspace, with the menu open | sections, then the conversations; the menu stays open; actions, workspace selector, filter; with many conversations only the list scrolls and the footer stays |
| Settings > General > Workspace, collapsed sidebar "hidden"; collapse in the Workspace | no menu; the logo in the top bar opens it |
| window at 1000px, then at phone width | header with the menu button, drawer with the conversations; right panel by the button of the top bar |
| right panel: resize, move, expand, float; terminal | as today |

## Baseline gates

| Gate, before the change | Result |
| --- | --- |
| type check of the application | exit 0 |
| `npx vitest run tests/unit/frontend tests/unit/structure tests/unit/plugins/workspaces`, real tree | 90 files, 844 passed |
| `validate_plan.py`, `validate_checks.py` | 0 errors |

## Complexity

6 - much less code, and one setting, but it is the frame of every page, with menu, drawer, router outlet and storage in one commit.

## Regression test

required: `root-shell.component.spec.ts` and `mock-app.spec.ts` (`keeps the menu open from Settings to the Workspace`) - the bug shipped, and every page depends on the shell.

## Implementation

`wrap.patch` applied clean, with no hand correction. 35 files, 573 lines in, 1,619 out.

| Slice | Commit |
| --- | --- |
| 1, the wrap | `ce6bcef9` |
| 2, the documents | the commit that carries this report |

**What got simpler:** one shell instead of a copy; no stored open-or-collapsed state of ours, no patched library handlers, no own header; `root-shell.component.ts` went from 881 to 628 lines.

**Baseline before the patch** (`npx vitest run tests/unit/frontend tests/unit/structure tests/unit/plugins/workspaces tests/unit/plugins/core`): 871 passed, 6 failed, all in `chat-docs`, `chat-move`, `settings-empty-state` and `b14-standards`, while another change to the chat components was uncommitted in the tree. The full front-end suite was not run before the patch (asked by the coordinator).

**Proofs**

| Proof | Result |
| --- | --- |
| `Build:` (core `tsc`, `ngc --noEmit`, `eslint`) | exit 0, 0, 0 (44 lint warnings, 0 errors) |
| shell specs, with settings-menu (C2 to C8, C12, C13) | 13 files, 95 passed |
| C10, `npm run test:frontend` | 449 files passed; 6146 passed, 13 skipped |
| node tests of the baseline plus `required-fields` (C14, structure test included) | 93 files, 900 passed |
| C1, C15, C16 | exit 0 |

**Order changed.** Slice 1 was committed after the type checks and the shell specs, at the request of the coordinator, with the owner waiting. Lint, the full suite and the node tests ran after it and passed, so there is no correction commit.

**Not done.** No browser: the look is for the owner. The plugins were not built: until the owner builds them the running server answers without `sideMenu` and the menu stays in `button`.

**Left for later.** A comment in `global.scss` still names `suppressLayoutTransition` (file kept out of this change). The comments of `shell-menu-actions/theme.ts` still say "header" (not in the list of comment files). `BUG-26-12-2026-02` is only recorded.

**Documented symbols:** `IRootShellTheme` and `rootShellTheme`, and the symbols whose comments came with the patch in `root-shell.component.ts`, `menu.service.ts`, `page-slots.service.ts`, `app.config.ts`, `shell-menu-footer.component.ts`, `GeneralSettings.sideMenu` and its constant; comment-only updates in `WorkspaceSidebarHostComponent`, `ShellMenuActionsComponent`, `menu-actions.registry.ts` and `WorkspacePageModel`.

## Tokens

- planner: not available
- implementer: not available
