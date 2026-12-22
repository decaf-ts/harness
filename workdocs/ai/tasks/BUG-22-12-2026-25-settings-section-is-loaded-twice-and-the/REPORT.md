# BUG-22-12-2026-25 settings section is loaded twice and the late load wins: report

**Base commit:** cf2abe2

The branch is shared. This task is `fa64ddc` (test), `e77934c` (fix), `aed2e48` (focus test) and `6882294` (focus fix);
review them with `git show <sha>`.

## Playbook: small-fix

Route: bug, the open `BUG-22-12-2026-25`. Three files, one mechanism, no contract change.

## Root cause

Confirmed in the running app. The router outlet keeps the page left behind mounted, and each page has its own
`app-settings-menu`. Every instance listened to the router and loaded the section into the shared page store:

- going to a second section: the kept page loads on `NavigationEnd`, the new page loads in its constructor;
- returning: the kept page and the page about to be destroyed both load on `NavigationEnd`.

`mainSeq` belonged to each instance, so it did not order the two loads.

Same cause, not in the bug file: the page destroyed on return cleared the shared sidebar items. After returning to a
section, the settings links disappeared from the sidebar (12 links, then 0).

## Decision

Remove the second producer instead of ordering it: what is written is shared by the whole application, so one root
service writes it. The page component only starts the service. No counter was added; `mainSeq` is now the only one and
orders every load. One obvious shape, no proposals.

## Files to change

src/frontend/src/app/components/settings-menu/settings-menu.component.ts
src/frontend/src/app/components/main/main.component.ts
src/frontend/src/app/components/main/main.component.spec.ts

## Complexity

3 - the logic moves as it is from the component to a root service; the risk is its lifetime, covered by the spec.

## Regression test

required: `main.component.spec.ts`, "pages kept by the router outlet": no test mounted two settings pages.

## Baseline gates

- `NO_COLOR=1 npm run test:frontend -- 'src/app/components/main/main.component.spec.ts'`
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` and `-p tsconfig.spec.json`: only `TS6059` errors about
  files outside `src/frontend`.
- ESLint ignores these paths.

While this task ran, the checkout did not compile: a parallel delivery was moving the files tab (from `b9358be`). The
green runs and the live app used a temporary copy of `6ed0d3a` with the three files above from this task.
The proof still has to be run again in the checkout when it compiles.

## Resolution

- `SettingsMenuService` (`providedIn: 'root'`) holds the menu and section logic; `SettingsMenuComponent` starts it.
- Focus (small addition asked for): `gateSubmit` remembers that Update had the focus when the save disabled it, and
  gives it back when it is enabled, only if the focus is on the body.

Proof before: `evidence/before-spec.txt`, 3 failed, 26 passed; `evidence/before-focus-spec.txt`, 1 failed, 30 passed.
After: `evidence/after-spec.txt`, 31 passed, "one save at a time" included.
Live before (`evidence/before-live.txt`) and after (`evidence/after-live.txt`): one load per navigation, the settings
links stay after returning, the late second read scenario ends `ok`, Update gets the focus back, and the scenarios of
BUG-21-12-2026-16 and BUG-22-12-2026-12 still pass. The late read was not run live before the fix; the spec and the
reviewer's run in the bug file show it. `GET /settings` is sent twice when the app opens: one is the application
preferences; the direct open of workflow sends its read once.

Documented symbols: module comment of `settings-menu.component.ts`, `SettingsMenuService`, `SettingsMenuComponent`,
`gateSubmit`, `host`, `refocusSubmit`.

## Tokens

- planner: not available
