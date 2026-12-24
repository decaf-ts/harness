# Plugin structure checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`; `cd src/frontend && npx tsc -p tsconfig.spec.json --noEmit`; `npx eslint plugins/workspaces plugins/memory plugins/skills plugins/git plugins/core plugins/creator plugins/browser plugins/files plugins/commands plugins/chat plugins/providers tests/unit/structure tests/unit/plugins/memory`
Run struct: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="structure/(plugin-structure|settings-layouts)" --verbose`
Run memory: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="tests/unit/plugins/(memory/|plugin-ui-exports)" --verbose`
Run creator: `NODE_OPTIONS=--experimental-vm-modules npx jest --runInBand --config plugins/creator/jest.config.cjs --testPathPatterns="/tests/(unit|integration)" --verbose`
Run browsertree: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="tests/unit/plugins/browser/(structure|docs|texts)" --verbose`
Run skills: `npm run test:frontend -- '../../../plugins/skills/src/ui/**/*.spec.ts'`
Run git: `npm run test:frontend -- '../../../plugins/git/src/ui/**/*.spec.ts'`
Run core: `npm run test:frontend -- '../../../plugins/core/src/ui/**/*.spec.ts'`
Run browser: `npm run test:frontend -- '../../../plugins/browser/src/ui/**/*.spec.ts'`
Run files: `npm run test:frontend -- '../../../plugins/files/src/ui/**/*.spec.ts'`
Run commands: `npm run test:frontend -- '../../../plugins/commands/src/ui/**/*.spec.ts'`
Run chat: `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`
Run providers: `npm run test:frontend -- '../../../plugins/providers/src/ui/**/*.spec.ts' '../../../plugins/providers/src/cli/ui/**/*.spec.ts'`
Run outside: `npm run test:frontend -- '../../../plugins/usage/src/ui/**/*.spec.ts' 'app/pages/settings/**/*.spec.ts' 'app/components/main/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/plugin-structure/plan.md`

Base commit: `88a5f661`. The number of a check is the number of its criterion, and each new test has it at the start of its title, as written
after `✓`. The proofs of a slice are run by hand from the root of the worktree, one at a time; `check_proofs.py` is not used, since it
reads `.specs/`, which this repository does not have.

75 checks in 12 slices · 3 one-way doors · 1 open, of which 0 block

## Checks

### S1 - workspaces

**C1** - With no `workspaces` entry the structure test passes; `plugins/workspaces/AGENTS.md` exists (AC 1)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  workspaces:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones
Proof: `test -s plugins/workspaces/AGENTS.md`

### S2 - memory

**C2** - With no `memory` entry the structure test passes (AC 2)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  memory:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C3** - `digestJson({ a: 1 })` is `015abd7f…f862`, an `undefined` member changes nothing, and two `newMemoryId()` are different v4 UUIDs (AC 3)
Proof: run memory | ✓ C3 keeps the digest and the ids

**C4** - The package root and `/backend` export both functions, `/shared` exports neither (AC 4)
Proof: run memory | ✓ C4 exports both from the root and the backend, not from shared

**C5** - A compiled View keeps its revision after a later write (existing test, the pin of the move) (AC 5)
Proof: run memory | ✓ pins read grants to the View revision so later writes are not visible without recompiling

### S3 - skills

**C6** - With no `skills` entry the structure test passes (AC 6)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  skills:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C7** - Stored values drawn, no Update button, and a commit with nothing changed sends 0 requests (AC 7)
Proof: run skills | ✓ preferences.component.spec.ts C7 draws what is stored and sends nothing unchanged

**C8** - A save carries the `excludedSkills` the server holds at that moment: `["beta", "gamma"]`, not the loaded `["beta"]` (AC 8)
Proof: run skills | ✓ preferences.component.spec.ts C8 keeps the names switched off meanwhile

**C9** - An invalid field goes with its saved value and the other change goes as typed (AC 9)
Proof: run skills | ✓ preferences.component.spec.ts C9 sends an invalid field with its saved value

**C10** - A failed read gives its reason in a `role="alert"`; Retry reads again and draws the form (AC 10)
Proof: run skills | ✓ preferences.component.spec.ts C10 reads again on retry

**C11** - A failed save keeps the typed text and the reason; Retry sends the same values (AC 11)
Proof: run skills | ✓ preferences.component.spec.ts C11 sends a refused save again on retry

### S4 - git

**C12** - With no `git` entry the structure test passes (AC 12)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  git:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C13** - Two entries give two list items; a press emits that entry; `aria-pressed="true"` only on the selected hash (AC 13)
Proof: run git | ✓ commit-rows.component.spec.ts C13 lists the commits and emits the one pressed

**C14** - `HEAD -> main` becomes `main`, current; `tag: v1` becomes `v1`; a bare `HEAD` draws no ref (AC 14)
Proof: run git | ✓ commit-rows.component.spec.ts C14 names the refs

**C15** - Rails are 28 px wide in a linear history and wider, equal in every row, with two lanes; a commit of ten days ago has its date (AC 15)
Proof: run git | ✓ commit-rows.component.spec.ts C15 gives every row the same rails and an age

**C16** - Operations grouped by path in the order received; `10 B`, `2.0 KB`, no size on a read or a failure; flags of running and failed (AC 16)
Proof: run git | ✓ session.component.spec.ts C16 groups the operations by file with their size

**C17** - The filter Edit keeps only the edits and is `aria-pressed="true"`; each kind has its count (AC 17)
Proof: run git | ✓ session.component.spec.ts C17 filters by kind

**C18** - Failed, empty and filtered to nothing have different texts, the first a `role="alert"`; a press emits the operation (AC 18)
Proof: run git | ✓ session.component.spec.ts C18 tells its states apart and emits the operation pressed

### S5 - core

**C19** - With no `core` entry the structure test passes (AC 19)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  core:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C20** - With `autosave`: no Update button; typing emits 0 `commitEvent`, leaving the field 1, Enter in an input 1, Enter in a text area 0 (AC 20)
Proof: run core | ✓ form.component.spec.ts C20 says when a value is ready

**C21** - Without `autosave`: the Update button is there and leaving a field emits 0 `commitEvent` (AC 21)
Proof: run core | ✓ form.component.spec.ts C21 keeps its button without autosave

**C22** - `fields` draws only the names given; with the `gate` switch off the other rows are hidden (AC 22)
Proof: run core | ✓ form.component.spec.ts C22 draws the fields asked for, behind their gate

**C23** - `<b>x</b>` as content is those characters, with 0 `b` elements, under its heading and path (AC 23)
Proof: run core | ✓ preview.component.spec.ts C23 shows the source as text

**C24** - The close button, the control of the window and Escape each emit `closed` once (AC 24)
Proof: run core | ✓ preview.component.spec.ts C24 closes in three ways

### S6 - creator

**C25** - With no `creator` entry the structure test passes (AC 25)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  creator:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C26** - The bundle registers `[CreatorRequest, CreatorAuditEvent]` with the console on (existing test) (AC 26)
Proof: run creator | ✓ mounts the requests controller, models, and pipeline when registerModel is exposed

**C27** - Both models are `false` in the exposure map of the server (existing test) (AC 27)
Proof: run creator | ✓ keeps CreatorRequest and CreatorAuditEvent off the generated CRUD routes

**C28** - A request is persisted from plan to rollback (existing test, the pin of the move) (AC 28)
Proof: run creator | ✓ drives install request -> plan -> build -> approve -> apply -> rollback end to

### S7 - browser

**C29** - With no `browser` entry the structure test passes (AC 29)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  browser:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C30** - The test of the plugin reads `ui/public-api.ts` as entry, in its tree and in its export rule (AC 30)
Proof: run browsertree | ✓ [C67] keeps the agreed tree and reports what does not match it
Proof: `grep -q 'sources\["ui/public-api.ts"\]' tests/unit/plugins/browser/structure.test.ts`

**C31** - 0 tracked files outside `workdocs/ai` name the old entry; the specs of the plugin pass (AC 31)
Proof: `! git grep -nE 'plugins/browser/src/ui/index' -- . ':!workdocs/ai'`
Proof: run browser | ✓ chrome-install.component.spec.ts

### S8 - files

**C32** - With no `files` entry the structure test passes, with the four components exported (AC 32)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  files:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C33** - 0 tracked files outside `workdocs/ai` name the old entry (AC 33)
Proof: `! git grep -nE 'plugins/files/src/ui/index' -- . ':!workdocs/ai'`

**C34** - The specs of the plugin pass over the renamed entry (AC 34)
Proof: run files | ✓ tab.component.spec.ts

### S9 - commands

**C35** - With no `commands` entry the structure test passes, for both rules (AC 35)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  commands:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C36** - A new command starts empty in the scope being listed; Cancel closes with 0 requests (AC 36)
Proof: run commands | ✓ form.component.spec.ts C36 opens empty and cancels

**C37** - A refused name or prompt gives its reason on the field and sends 0 requests; typing there clears it (AC 37)
Proof: run commands | ✓ form.component.spec.ts C37 refuses a field until it changes

**C38** - An edit has Delete and no field `name` or `scope`; a refused confirmation deletes 0 (AC 38)
Proof: run commands | ✓ form.component.spec.ts C38 deletes only what was confirmed

**C39** - Each program starts closed, with its number of importable commands, and says when it is not installed (AC 39)
Proof: run commands | ✓ import.component.spec.ts C39 lists the programs closed

**C40** - Select all takes every importable candidate, then none; a skipped one is disabled with its reason (AC 40)
Proof: run commands | ✓ import.component.spec.ts C40 selects what can be imported

**C41** - The request carries `mode: "symlink"`; counts and one alert for each failure appear; Rescan clears both (AC 41)
Proof: run commands | ✓ import.component.spec.ts C41 imports as a link and reports

**C42** - Loading, empty and failed are apart; Retry lists again (AC 42)
Proof: run commands | ✓ list.component.spec.ts C42 tells its states apart

**C43** - A created row has switch, edit and delete; a built-in name over a file not ours has only a disabled delete; `registrationError` is an alert (AC 43)
Proof: run commands | ✓ list.component.spec.ts C43 offers what each row can do

**C44** - A linked command asks with `linked` true; a failed delete gives its reason and keeps the row (AC 44)
Proof: run commands | ✓ list.component.spec.ts C44 deletes a link and says why it failed

### S10 - chat

**C45** - With no `chat` entry the structure test passes (AC 45)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  chat:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C46** - Index 9 of 3 selects the third, named by `aria-activedescendant`; an empty list names none (AC 46)
Proof: run chat | ✓ at-file-picker.component.spec.ts C46 keeps the active row inside the list

**C47** - A click emits `pick` once after 100 ms; Escape emits `dismiss`; `navigateActive` emits for a folder, not for a file (AC 47)
Proof: run chat | ✓ at-file-picker.component.spec.ts C47 picks once, dismisses and enters folders

**C48** - Loading, failed with its message, empty and truncated are apart (AC 48)
Proof: run chat | ✓ at-file-picker.component.spec.ts C48 tells its states apart

**C49** - `h2`, `ol start="3"` with its nested list, `th`/`td` and a code block with its language (AC 49)
Proof: run chat | ✓ markdown.component.spec.ts C49 draws each block as its element

**C50** - `javascript:` gives 0 `a`; `https:` opens a new tab with `noopener noreferrer`; `./file` has no `target`; `<img src=x>` gives 0 `img` (AC 50)
Proof: run chat | ✓ markdown.component.spec.ts C50 draws nothing unsafe

**C51** - While streaming, an open fence is a code block with 0 carets, and a last block of text has 1 (AC 51)
Proof: run chat | ✓ markdown.component.spec.ts C51 follows a text that streams

**C52** - Disabled by default: `aria-disabled="true"`, no `disabled` attribute, 0 events on click (AC 52)
Proof: run chat | ✓ mic-button.component.spec.ts C52 stays focusable while disabled

**C53** - Enabled: 1 `toggleEvent` for each click, `aria-pressed` as `recording`, `label` as name and tooltip (AC 53)
Proof: run chat | ✓ mic-button.component.spec.ts C53 reports each click and its state

**C54** - A press emits the id; `aria-current` only on the active mark; 0 messages give 0 `nav` (AC 54)
Proof: run chat | ✓ navigation.component.spec.ts C54 goes to the message pressed

**C55** - The card shows while the mark is pointed at or focused, and leaves when both end; no reply, no reply text (AC 55)
Proof: run chat | ✓ navigation.component.spec.ts C55 previews the message

### S11 - providers

**C56** - With no `providers` entry the structure test passes, for both rules (AC 56)
Proof: `! sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -qE '^  providers:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C57** - Loading, empty and failed are apart; Retry lists again (AC 57)
Proof: run providers | ✓ list.component.spec.ts C57 tells its states apart

**C58** - Arrows turn at both ends, Home and End go to them, the focus follows, and one tab has `tabindex="0"` (AC 58)
Proof: run providers | ✓ list.component.spec.ts C58 moves with the keyboard

**C59** - Destroying the list saves what was typed and drops the draft (AC 59)
Proof: run providers | ✓ list.component.spec.ts C59 saves on the way out

**C60** - Enter saves the new name; Escape and a blank name send 0 requests (AC 60)
Proof: run providers | ✓ pane.component.spec.ts C60 renames in place

**C61** - The question has the session titles escaped; a refusal removes 0, a confirmation 1 (AC 61)
Proof: run providers | ✓ pane.component.spec.ts C61 removes only what was confirmed

**C62** - Saving, saved and refused are apart, Retry sends again; a program has its facts and 0 menus (AC 62)
Proof: run providers | ✓ pane.component.spec.ts C62 reports the save and the program

**C63** - 8 models have no search, 9 have one, which matches id and name (AC 63)
Proof: run providers | ✓ models.component.spec.ts C63 searches a long list

**C64** - A repeated id, `a b` and `0` tokens are refused on their field and the window stays open (AC 64)
Proof: run providers | ✓ models.component.spec.ts C64 refuses what the window cannot save

**C65** - Unknown models are added with `enabled: false`, known ones unchanged; a refusal gives its reason (AC 65)
Proof: run providers | ✓ models.component.spec.ts C65 adds what the provider lists

**C66** - With a program: 0 add, edit, test, default and delete buttons; the fetch and the switches work (AC 66)
Proof: run providers | ✓ models.component.spec.ts C66 only fetches and switches for a program

**C67** - One row open at a time, `aria-expanded` with its region; the second press closes it (AC 67)
Proof: run providers | ✓ accordion.component.spec.ts C67 opens one row at a time

**C68** - Loading, empty and failed are apart; leaving saves what was typed (AC 68)
Proof: run providers | ✓ accordion.component.spec.ts C68 tells its states apart and saves on the way out

**C69** - `  work  ` creates `work` and empties the field; blank keeps the button disabled (AC 69)
Proof: run providers | ✓ quota.component.spec.ts C69 creates a profile

**C70** - A saved token is sent once, the field is empty, the notice shows, and the page holds the token 0 times (AC 70)
Proof: run providers | ✓ quota.component.spec.ts C70 saves a token without showing it

**C71** - Signed out and the four answers of the quota have a text each; Remove only for a profile that is neither terminal nor default; Refresh asks with `true` (AC 71)
Proof: run providers | ✓ quota.component.spec.ts C71 tells its states apart

### S12 - the end of the queue

**C72** - `PENDING` holds one plugin, `voice` (AC 72)
Proof: `test "$(sed -n '/^const PENDING/,/^};/p' tests/unit/structure/plugin-structure.test.ts | grep -oE '^  [a-z-]+:')" = '  voice:'`
Proof: run struct | ✓ every plugin of the folder follows the rules, but for the pending ones

**C73** - The rules are the ones of the base (AC 73)
Proof: `git diff --quiet 88a5f661 -- tests/unit/structure/plugin-rules.ts`

**C74** - `plugins/voice` is the one of the base (AC 74)
Proof: `git diff --quiet 88a5f661 -- plugins/voice`

**C75** - The specs of `usage`, of the settings registry and of the main page pass (AC 75)
Proof: run outside | ✓ places.spec.ts
Proof: run outside | ✓ plugin-settings.registry.spec.ts
Proof: run outside | ✓ main.component.spec.ts

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| plugins leaving `PENDING` (11) | `workspaces` C1 · `memory` C2 · `skills` C6 · `git` C12 · `core` C19 · `creator` C25 · `browser` C29 · `files` C32 · `commands` C35 · `chat` C45 · `providers` C56 | - |
| components that get a spec (17) | `skills/preferences` C7 · `git/commit-rows` C13 · `git/session` C16 · `core/form` C20 · `core/preview` C23 · `commands/form` C36 · `commands/import` C39 · `commands/list` C42 · `chat/at-file-picker` C46 · `chat/markdown` C49 · `chat/mic-button` C52 · `chat/navigation` C54 · `providers/list` C57 · `providers/pane` C60 · `providers/models` C63 · `providers/accordion` C67 · `providers/quota` C69 | - |
| plugins whose `/ui` entry changes (4) | browser, 2 C29 · files, 4 C32 · commands, 2 C35 · providers, 5 C56 | - |
| one-way doors (3) | names out of memory `shared` C4 · for-nest in creator C25 · new names in `/ui` C35 | - |
| pairs of creator suites with a partial Nest (2) | `creator-bundle`, `creator-console-bundle` C26 · `creator-unlock`, `creator-console-pipeline` C28 | - |
| unsafe text in markdown, AC 50 (4 examples) | `javascript:` C50 · `https:` C50 · `./file` C50 · `<img>` C50 | - |
| ref forms, AC 14 (3 examples) | `HEAD -> main` C14 · `tag: v1` C14 · bare `HEAD` C14 | - |
| quota answers, AC 71 (5) | signed out C71 · unsupported C71 · unauthorized C71 · unavailable C71 · stale C71 | - |

## Swept

- validation: C9, C37, C64
- failure modes: C10, C11, C18, C41, C44, C48, C57, C62, C68
- idempotency: C7, C47 - nothing is sent twice by one gesture
- authorization: C27 - the generated routes of the creator tables stay closed; no other route is touched
- concurrency: C8 - names switched off between the read and the save; order of slow answers is `existing - ProvidersLayoutModel.spec.ts` and the save queue
- data lifecycle: C5, C28
- dependency failure: n/a - no external service is called by what changes
- state transitions: C20, C36, C51, C67
- observability: n/a - no log or metric changes

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none yet
- **Boundary:** workspaces: C1 closed at `43889f2b`; memory: C2 to C5 closed at `1333e091`; skills: C6 to C11 closed at `684a3bd2`; git: C12 to C18 closed at `e16a56cd`; core: C19 to C24 closed at `d226c085`; creator: C25 to C28 closed at `08078af7`; browser: C29 to C31 closed at `2894e4c9`; files: C32 to C34 closed at `502f2b4a`; commands: C35 to C44 closed at `1e86bca3`; chat: C45 to C55 closed at `60203518` (C55 completed at `a421994e`); providers: C56 to C71 closed at `51d65462` (C71 completed at `e67662b0`); close: C72 to C75 proven at `544bec55`; each implementer writes here the checks it closed and the sha
- **Abandoned:** none
- **Walked:** not by an agent - the owner validates each plugin in the application
