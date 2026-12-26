# Review: the side panel becomes a plugin, step A

Commits: `1243eb32`, `1ca6b9aa`, `017d7a02`, `8e875b1e`, `b5bf61d9`. Every copied file was compared with its origin.
Sensitive data: none found.

## Refusing findings

### 1. Major - the copy no longer reacts when the workspace changes under the same session

`plugins/side-panel/src/ui/components/tabs/tabs.component.ts:245`

The old effect read `this.page.activeWorkspaceId()`. The copy reads only `rightPanelPage()`, which is the same object while the
page stays, so a change of workspace with the same session no longer runs `showPanel` -> `enter` -> `touch`. The new workspace is not
counted as the most recent and, at the limit of 50, its tabs are the ones dropped. No criterion asks for this, and the report says
"Deviations: None".

Reach today is small: it takes 50 workspaces and a panel that stays mounted. In the Workspace, moving the first message changes the
workspace this way (`workspace.service.ts:2440`), but the navigation after it, by its own comment, rebuilds the page, which hides the effect.

Proof, the same test added to the old and to the new `hooks` spec: 50 workspaces used, `w2` the oldest; session `s1` goes from `w1` to
`w2`, opens tab `k`, visits a new workspace and comes back.

| Code | Result |
| --- | --- |
| old panel | passes, `['k']` |
| copy at the head | fails: `expected [] to deeply equal [ 'k' ]` |
| copy with line 245 as `rightPanelPage()?.workspaceId();` | passes |

Fix: that one line, and a test.

### 2. Major - a hidden tab takes the folder of another page (AC 9)

`plugins/side-panel/src/ui/components/tabs/tabs.component.ts:941` (`fillPath`), with `ofWorkspace` at line 892

`fillPath` fills every tab with an empty folder whose workspace equals the one on screen. Two pages with no workspace both give
`undefined`, so they match. The contract allows `workspacePath()` to be `undefined` "while it is not known yet"
(`registry.ts`, `RightPanelPage`). A tab opened at that moment in page A gets the folder of page B for good when B comes on screen:
a terminal or a file tab would point at the wrong project. C16 does not see it, because its folder is known from the start.

Proof, a test added to the new `hooks` spec: page `pa` (no workspace, no folder yet) opens a tab, page `pb` (no workspace, `/other`)
registers. Required: the tab of `pa` keeps `''`. Printed: `expected '/other' to be ''`.

Fix: a tab with no workspace is filled only when its own key is on screen, the rule `inputsFor` already has; and a test.

## Notes (they refuse nothing)

- `ofWorkspace` has the same cause in `applyUpdate` (line 896) and `mayLeave` (line 981): with two pages with no workspace, a file removed or
  a leave question in one also reaches the tabs of the other. Read, not run. Decision 7 of the report (a page gives an id of its own) avoids it if
  the contract says so; today `RightPanelPage` says `null` is enough. The planner should choose one of the two.
- `showGuests` -> `addTo` (line 868): a guest of a session that is not on screen, with no other tab, takes the workspace and folder of the page on
  screen. The old panel does the same between workspaces. Look at it before step B, when a second page makes it more common. Read, not run.
- `components/tabs/README.md:15` still says the context comes from "the active workspace", and `registerRightPanelPage` is not in that README. Left for the
  implementer: this review was told to change and commit nothing.
- `plan.md:3` quotes the owner naming an AI tool and a model, in a public repository. The owner may prefer to shorten it.
- The width of the shared menu (16rem against 13rem) is declared in the report. Not verified on a screen: the owner validates.

## What the owner cares about

| Question | Answer |
| --- | --- |
| Nobody uses the copy | yes: C3, and the generated list, server and `mmpm` skip it by `reference` |
| The present panel did not change | yes: C4, no commit touched it, `config.ts`, the root `package.json` or the frontend configs |
| The copy behaves the same | no: finding 1. `enter`, `adopt`, `restoreTabs`, `showGuests`, `mayLeave` and Ctrl+P are otherwise equal, but for the page |
| It does not read the Workspace by itself | yes: C12 |
| Any page can give the context | yes for session and known folder (C13, C16); not while the folder is unknown: finding 2 |
| No more than needed | yes: no class, option or file beyond the plan |
| No private name or outside path | none found |

The menu acts on the tab right clicked after it closes: `menuTab` is not cleared by `closeEvent` (C14). The rule that keeps a draft from another page
is at `state.service.ts:236-246`; read, its removal lets `p1` adopt `draft:w1`, which C13 refuses (the implementer ran that; it was not run again here).
The structure tests changed only in the three places the plan names.

## Gates

| Gate | Result |
| --- | --- |
| `tsc -p tsconfig.json --noEmit`; frontend `tsconfig.app.json`; `eslint tests/unit/structure` | exit 0, each |
| Run structure (C1, C2, C6, C11) | 35 files, 423 passed |
| Run screen (C9, C13, C14, C16) | 4 files, 41 passed |
| Run old (pin) | 7 files, 42 passed |
| C3, C4, C5, C7, C10, C12, C15 | exit 0, each |
| C8 | old 38, new 41, none lost |
| `code-reviewer` scripts | 70/100, no critical or high issue; 5 medium, from heuristics. The range includes commits of others. Supporting evidence only |

The specs ran in the shared tree, which had uncommitted changes of others in the shared menu. The probes ran on a copy of the committed head, outside the
repository; no code here was changed. The pin was not run at the base commit, as the reviewer prompt says.

Incident: preparing that copy, a command of this review left a stray link `node_modules/node_modules` for a few seconds. It was removed and checked.

Tokens: not available.

CHANGES REQUESTED

---

# Re-review 1

Commit: `85e3d0e3`, the only one after `b5bf61d9` that names side-panel. It changed `tabs.component.ts`, `tabs.hooks.spec.ts` and `REPORT.md`, nothing else.

| Point | Result |
| --- | --- |
| Finding 1 (workspace changes, same session) | closed: my test fails on `b5bf61d9` and passes at the head |
| Finding 2 (folder of another page) | closed: same; the tab also learns its own folder when its page comes back |
| Tabs with a workspace in `applyUpdate` and `mayLeave` | nothing lost: every session of the workspace is reached and no other workspace is; same result before and after |
| Tabs of another page with no workspace | no longer reached |
| Tabs of the same page with no workspace | **lost**: finding 3 |

The three new tests of the fixer fail on the old component and pass on the new one.

## Refusing finding

### 3. Major - the comparison is by session, not by page

`plugins/side-panel/src/ui/components/tabs/tabs.component.ts`, `ofWorkspace`: `tab.context?.key === this.store.key()`

The key is the session. In a page with no workspace, the tabs of its other sessions no longer count as its own, although the new comment
says "a tab belongs to the page on screen". The fix brought this in: the same two tests pass on the component of `b5bf61d9`.

One page, no workspace; tab `a` opened in session `p1`, tab `b` in session `p2`, `p2` on screen:

| Action | Required | At the head |
| --- | --- | --- |
| leave question | asks `['a', 'b']` | `['b']`: unsaved work in `a` is not asked about |
| rename through `updateRightPanelTabs` | `['new-a', 'new-b']` | `['a', 'new-b']`: `a` keeps the old name |

No page of the product is like this today, but serving such pages is what the copy is for, and the contract allows their session to change.

Fix: keep in the context of the tab the page that opened it, and compare that when there is no workspace. A page that leaves and comes back must then
register the same object. The alternative is decision 7: every page with no workspace gives an id of its own, and the contract says so. The planner chooses.
Add a test with two sessions in one page.

## Notes

- `fillPath`: its new last clause (`!!tab.context.workspaceId || tab.context.key === key`) is always true after `ofWorkspace`; without it every test gives the
  same result. Once finding 3 is fixed by page it may be needed again, so decide it there.
- `mapClosed` (`state.service.ts`) still compares only the workspace, so a rename in one page with no workspace reaches the recently closed tabs
  of another. Same cause as finding 3. Read, not run.

## Gates

Type checks (root, frontend, plugin) and lint: exit 0. Structure 423, side panel 44, old panel 42, all passed. C3, C4, C5, C12: exit 0. C8: old 38, new 44, none lost.
My tests ran on a copy of the committed head, outside the repository. Tokens: not available.

CHANGES REQUESTED

---

# Re-review 2

Commit: `f960a31c`, the only one after `85e3d0e3` that names side-panel. It changed `tabs.component.ts`, `tabs.hooks.spec.ts`, `state.service.ts` and `REPORT.md`.

| Point | Result, by my own tests |
| --- | --- |
| Finding 3: two sessions in one page with no workspace, leave question and rename | closed: fail on `85e3d0e3`, pass at the head |
| Two pages with no workspace: folder, leave question, rename | apart, pass |
| A tab whose page is gone, with no page or with a new page on screen | matches no other, pass |
| Restored, reopened and moved (draft to session) tabs | carry their page, pass |
| Guest tabs | carry the page on screen when they arrive; see note 2 |
| Tabs with a workspace, and findings 1 and 2 | still right, pass |

No refusing finding is left.

## Notes, to settle before a second page exists

Each was run at the head. None touches a tab with a workspace, and no page of the product is without one today.

1. Minor, `tabs.component.ts:955`, last clause of `fillPath`. In a page with no workspace, a tab opened while the folder is unknown never learns it if the folder arrives
   while another session of that page is on screen: shown it is right (`|/p`), hidden it loses the folder (`|`). It worked on `b5bf61d9`. The rule was my suggestion for finding 2, and with
   `ofWorkspace` comparing the page it is no longer needed: without the clause my test and all of the plugin's hooks tests pass. If the sessions of one page may have
   different folders, keep the clause and make the effect also read the key.
2. A guest that names a session of page A and arrives while page B is on screen, with no other tab of that session, is taken as of page B (`addTo`, line 868). The panel does not know
   which page a session belongs to. The old panel does the same between workspaces.
3. `mapClosed` (`state.service.ts`) compares only the workspace: a rename in page B also renames the recently closed tab of page A with the same key
   (`expected 'new-a' to be 'a'`). It was so before the fixes. A closed tab would have to keep its page too.

## Gates

Type checks (root, frontend, plugin) and lint: exit 0. Structure 423, side panel 46, old panel 42, all passed. C3, C4, C5: exit 0. C8: old 38, new 46, none lost.
My tests ran on a copy of the committed head, outside the repository. Tokens: not available.

APPROVED

---

# Step B, slices 1 and 2

Commits: `0a3d269f` and `e64e40e4`, base `90032492`. The switch (slices 3 and 4) is not built and was not judged. My tests ran in a copy of `e64e40e4` outside the repository.

## Findings that refuse

### 1. Major: after a login the settings are never read (criterion 9)

`plugins/side-panel/src/ui/plugin.ts:35`: `start()` runs when the application starts and keeps the value of the token (`token: token?.()`) for ever. The login form stores the token and
goes to `/home` with no reload (`src/frontend/src/app/handlers/LoginHandler.ts`). So on a server with a token, every read after the login goes without it, is refused, and is asked again
with the same missing token. The saved values are ignored until the page is loaded again.

How to see it: a test of `plugin.spec.ts` with a token that is `undefined` at `start` and `"tok"` after it, a server that answers 401 without it, and three conversations.

| | Requests | Settings |
| --- | --- | --- |
| required | `Bearer tok` in the first read after the login | the saved ones, `closedTabs` 3 |
| printed | `P1 sent [null,null,null]` | `{"closedTabs":8,"openInNewConversation":false,"closeWithLastTab":true}`; `expected 8 to be 3` |

Smallest correction: keep the function, and call it in the effect, at each read. Add this test.

### 2. Major: with "close with the last tab" off, a last tab ended by the server leaves no "New tab" (criterion 7)

`plugins/side-panel/src/ui/components/tabs/tabs.component.ts:816`: `showGuests` takes the tab out with `store.remove` and never reaches `shutIfEmpty`, the owner of this decision. The criterion
says "WHEN the last tab of the session on screen closes ... also when only the server had opened it". The test of C11 closes the guest with the cross, so it passes with the criterion false.

| Setting off, one guest tab, the server drops it | Required | Printed |
| --- | --- | --- |
| nothing stored (only the server opened the panel) | open, one "New tab" | `P2a open= false titles= []`: the panel closes |
| opened by the person, who closed "New tab" | open, one "New tab" | `P2b open= true titles= []`: open and empty |

Smallest correction: after that removal, when the setting is off, call `shutIfEmpty` with the key of the tab. Not when it is on: it would store `open: false`, and the next guest would no longer open the panel, which it
does today. Add both cases to C11.
If the planner meant only a close by the person, criterion 7 has to say so; the second case would still leave an empty panel.

## Notes

- Already so at the base, with the default settings: the second case above also leaves the panel open and empty (`P2c default open= true titles= []`). Outside this work; it deserves a BUG file, which this dispatch does not let me write.
- `recentlyClosed` cuts by `settings().closedTabs` again, although `remember` and `keepClosed` of the state service already keep the list within it. One of the two is enough.
- The three flagged decisions are right: trimming what is remembered (the plan asks "at once, for what is already remembered too"), `applySettings` as the one place that converts, and the two extra texts, which the model names.
- The scripts of `code-reviewer` say BLOCK, 75/100, for a "hardcoded secret" in `plugin.spec.ts`: it is the made-up word `tok` of a test. No sensitive data, private path or name of an AI in the two commits.

## Looked at and right, by my own tests

Close all in two panes with the setting off; a file of a hidden session deleted, with the other session closed; a guest of a session in another workspace with the panel closed (`w2`, `/two`, still closed); a draft closed by the person stays closed with its first message, and an existing conversation keeps its state.
By reading: one owner for "whose tab is it" (`belongsTo`), no constant left beside the settings, the light entry reaches no component, no structure rule changed.

## Gates

| Gate | Result |
| --- | --- |
| Type checks: root, plugin, frontend | exit 0 |
| `npm run lint` | exit 1, 2 errors and 44 warnings, as in the baseline of the report; `npx eslint plugins/side-panel` exit 0 |
| Run screen (C1 to C4, C8, C9, C11, C12) | the 55 tests of the delivery pass; 3 of my 8 fail (findings 1 and 2) |
| Run settings (C5 to C7) | 15 passed |
| Run structure (C13) and the check of the titles | 678 passed; exit 0 |
| C22, `lock.mjs --check` | exit 0 |
| `npm ci --dry-run --legacy-peer-deps --offline` | exit 0, the lock file unchanged |
| C10, C14 to C21 | come with the switch |

Tokens: not available.

CHANGES REQUESTED

## Re-review

Commits: `022d63cb` (and `8092603d`, only lint of a test). My tests ran in a copy of `022d63cb` outside the repository, with the new code and with the old one (`8092603d`) under the same tests.

| Point | Result |
| --- | --- |
| Finding 1, the token | closed at the cause: `P1 sent ["Bearer tok"]`; the test `reads the settings with the token of the login` fails with the old code |
| Finding 2, setting off (P2a, P2b) | closed: one "New tab" in both; the test of C11 fails with the old code |
| Empty panel with the default options | closes, but stores `open: false`: finding 3 |
| Second cut of `recentlyClosed` | gone |

### 3. Major, new: with the default options the server closes the panel of the person and hides the next terminal

`plugins/side-panel/src/ui/components/tabs/tabs.component.ts:819`, in `showGuests`: `shutIfEmpty` runs right after the removal, before the new tabs of the same list are added, and stores `open: false`.
The person opened the panel, closed "New tab" and is left with the terminal of the agent:

| Default options | Old code | `022d63cb` |
| --- | --- | --- |
| one list drops terminal `g` and brings `h` (P10) | open, `["h"]` | `[false,false,["h"]]`: the panel closes with `h` inside |
| the list becomes empty, a later one brings `h` (P9) | open, `["h"]` | `[false,false,["h"]]`: `h` stays hidden |

Each row is `[isOpen, stored open, tabs]`. The new test covers the next guest only when nothing was stored. With the setting off the same order leaves a useless "New tab" beside `h` (P10: `["h", "New tab"]`, before `["h"]`).

Smallest correction: decide after the new guests are in, only for the sessions left with no tab; with the default options forget the stored `open` (`patch(key, { open: undefined })`) instead of storing `false`, so the panel
closes when empty and opens with the next guest. Add P9 and P10 to C11, with the setting on and off.

Right: a panel the person closed stays closed when the server ends the tab of a hidden session, with the setting on and off.

Gates: the three type checks exit 0; `npm run lint` with no error; the 56 tests of the delivery in Run screen pass, 3 of my 11 fail (finding 3); `session-info.test.ts` and the two structure tests of a plugin pass. The other structure tests were not run again.
Tokens: not available.

CHANGES REQUESTED

### Finding 3, answered in `185992ac`

Closed at the cause: `showGuests` decides once, after the new tabs of every entry are in, and with the default options forgets the stored `open`. My 19 tests pass in a copy of `185992ac`; 7 of them, and the extended test of C11, fail with the `tabs.component.ts` of `022d63cb`.

| Tried, with the setting on and off | Result |
| --- | --- |
| P1, P2a, P2b, P9, P10 | right |
| One entry drops its tab and another brings one at the same time | open with the new tab, no useless "New tab" |
| The tab of a hidden session ends | nothing opens in the session on screen; on return, closed by default, "New tab" with the setting off |
| The person had closed the panel | stays closed, also when the next tab arrives |

Gates: the three type checks and `npx eslint plugins/side-panel` exit 0; the 56 tests of the delivery in Run screen pass. No refusing finding is left in slices 1 and 2. C10 and C14 to C21 come with the switch. Tokens: not available.

APPROVED

---

# Step B

Commits: `65ad27fa` (the switch) and `0b28a2a1` (the record), parent `1e84a649`. Slices 1 and 2 are approved above. Sensitive data: none found (the only token-like literal is the made-up test bearer `tests/integration/server/side-panel-plugin.test.ts:16`). Every run was made in a clean copy of `0b28a2a1` outside the repository, with its own `node_modules` and build artifacts; a second copy of `1e84a649` held the pin. The repository tree was not changed, built, tested or committed in. The full evidence is in `workdocs/ai/reports/REVIEW-side-panel-b.md`.

## Findings that refuse

None.

## What was verified

- Pin at the base (`1e84a649`): old `right-panel` + `workspaces` specs 25 files, 469 passed, as the baseline. Pin at the head: the 38 old titles are all in the plugin specs (`old: 38, new: 56`), and every C21 test passes with unchanged expectations; the user specs differ only in imports, names and the page.
- Shape: one owner for "whose tab is it" (`belongsTo`, open and closed tabs); the three settings only in the state service, defaults from the model, no old constant; the switch is one commit and `src/ui/harness/right-panel` is gone in it; the Workspace page is registered in `WorkspacesPlugin.start()` on its `DestroyRef`, with `WorkspaceService` built by the first reading under `untracked`; `src/ui` takes only `@decaf-ts/harness-side-panel/ui/registry`; no structure rule loosened beyond the three the plan names; no pending-work row; no document still puts the panel in `src/ui` or calls the plugin a reference; the ticket stays open for Open with; no secret, private name, outside path, AI line, `environment.ts` or other session's work in either commit.
- Criteria 1 to 3 and every setting named in the review prompt, by my own probes in the copy (10 plugin specs and 1 shell spec): all pass, including two sessions of one page with different folders, a guest of another workspace with the panel closed, a rename across two pages with no workspace, an existing conversation, a conversation closed by the person, late settings, a narrow window, a guest-only panel, Close all in two panes, a hidden session and a smaller number of closed tabs.

## Notes

- `src/frontend/src/app/components/shell-menu-actions/menu-actions.registry.ts:4`: the new summary points at `src/ui/harness/plugins` for "the shared registries", but that folder has lazy loading and active plugins; the shared signal registries live in `src/ui/harness/workspaces/`. A one-line doc inaccuracy left as a note because this dispatch may write only `REVIEW.md` and the review report. DECISION FLAGGED FOR REVIEW: leave it as a note vs fix the comment here.
- `src/frontend/src/app/plugins/plugin-panels.spec.ts:185`: the assertion on `harness-right-panel-stub` is vacuous after the stub component was deleted; line 183 still checks that the terminal mounts.
- `tests/integration/server/side-panel-plugin.test.ts:16`: the code-reviewer scripts' BLOCK (75/100) is their secret heuristic firing on the test's made-up bearer; not sensitive data.
- In the clean copy the three failures recorded by the implementer behave as follows: `ng-serve.test.ts` passed on rerun (random port), `chart-presets.test.ts` GU32 fails the same way (reads the library bundle under `node_modules`, unrelated), `main.component.spec.ts` passed 111/111 (did not reproduce off the shared tree).
- `graphify update .` was not run; `graphify-out` is gitignored and stale until the owner refreshes it.

## Gates

| Gate | Result |
| --- | --- |
| Type checks: root, plugin, frontend | exit 0 each |
| `npm run lint` | exit 0, 44 warnings |
| `npm run build`; `npm --prefix plugins/side-panel run build` | exit 0 each; `environment.ts` restored in the copy |
| Run screen / general / shell / users / settings | 56, 431, 86, 869, 15 passed |
| Run structure | 77 files, 837 passed (with git metadata in the copy for the git-based tests) |
| Run server | 4 files, 12 passed |
| C13, C14, C15, C19, C22 | exit 0 each; C15 `old: 38, new: 56` |
| Pin at `1e84a649` | 25 files, 469 passed |
| Reviewer probes | 11 passed |
| `code-reviewer` scripts | 75/100 BLOCK from the test-token heuristic; quality scores 94/A and 96.4/A |

What the owner must look at is listed in `workdocs/ai/reports/REVIEW-side-panel-b.md`: the panel on a restarted server (tabs, split, menu, Ctrl+P, unsaved, new conversation, archive, terminal, detached window, bottom, narrow window), the three settings in "Painel lateral", the Sites and Side conversation empty states (no longer centred by the old wrapper) and the shared tab menu's width.

Tokens: not available.

APPROVED
