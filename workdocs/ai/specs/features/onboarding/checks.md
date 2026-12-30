# First-run onboarding - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint plugins/core plugins/providers plugins/workspaces src/backend/plugins src/frontend/src/app`
Run lib: `(cd "$(DECAF_LIB_SYNC_RESOLVE_ONLY=1 bash bin/lib-sync.sh)" && NO_COLOR=1 npm run test:fast -- --include='**/crud-wizard.component.spec.ts')`
Run server: `npx vitest run tests/unit/plugins/core/general-settings.test.ts tests/unit/plugins/plugin-onboarding.test.ts plugins/providers/tests/unit/connection-test.test.ts tests/unit/structure/onboarding.test.ts --reporter=verbose`
Run window: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/core/src/ui/**/onboarding*.spec.ts'`
Run theme: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/core/src/ui/theme/theme-mode.service.spec.ts'`
Run provider: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/providers/src/ui/**/onboarding*.spec.ts'`
Run workspace: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/onboarding*.spec.ts' '../../../plugins/workspaces/src/ui/**/folder-browser*.spec.ts' '../../../plugins/workspaces/src/ui/**/harness-new-workspace-dialog*.spec.ts'`
Run first: `NO_COLOR=1 npm run test:frontend -- '**/onboarding.guard.spec.ts' '**/main.component.spec.ts'`
Run path: `npx vitest run tests/integration/server/onboarding.test.ts --reporter=verbose`
Run folders: `npx vitest run tests/unit/core/workspace/work-folder.test.ts tests/unit/core/home/harness-home.test.ts tests/unit/core/home/harness-home-fix2.test.ts tests/unit/core/skills/skill-fs-provider-roots.test.ts tests/unit/cli/config-home.test.ts tests/unit/structure/harness-home-owner.test.ts tests/unit/plugins/browser/config.test.ts tests/unit/plugins/workspaces/workspace-settings.test.ts --reporter=verbose`
Run folders path: `npx vitest run tests/integration/server/folders.test.ts --reporter=verbose`
Run home row: `NO_COLOR=1 npm run test:frontend -- '../../../plugins/core/src/ui/components/home-row/*.spec.ts'`
Plan: `.specs/features/onboarding/plan.md`

A test that does not exist yet is written by its slice, in the file and with the title given here. One run at a time, from the root. No proof uses a real key, a real provider or a real CLI: the providers are answered by a local server, `claude` by the program of test that `tests/integration/server/cli-provider.*` already has.

A `browser` proof is a picture of the running application at the size of the drawing, saved beside it as `<picture>.running.png` and compared item by item. The other widths, the dark palette and the English of each state are looked at too, by the list of the prompt of the slice; those pictures are not kept.

The drawings show the three steps together, and slices S1 to S3 do not have them all. There a `browser` proof compares the content of the step (from its title to the last field or row, the extra button and the status line) and leaves out the bar, Back, Skip and the words of Next. The `.running.png` files that count are the ones S4 takes, of all the states, with the three steps; the checks with a `browser` proof are closed only then.

88 checks in 6 slices · 5 one-way doors · 0 open, of which 0 block

## Checks

### S0 - The library takes the actions of a step

**C1** - An element with `wizardActions` is between Back and Next on the first, a middle and the last page (AC 1)
Proof: run lib | ✓ draws the projected actions between back and next

**C2** - With nothing projected the row has exactly the two buttons it had (AC 2)
Proof: run lib | ✓ keeps the row as it was with nothing projected

**C3** - The link and the types of the library in this repository (AC 3)
Proof: `test -L node_modules/@decaf-ts/for-angular && grep -q CRUD_WIZARD_PAGE_CHANGE_HANDLER angular-lib/types/decaf-ts-for-angular.d.ts && grep -rq wizardActions angular-lib/fesm2022`

### S1 - The window and the plugins

**C4** - `/onboarding` draws the brand, one bar for each step, title, text, language and theme, and neither menu nor header (AC 4)
Proof: browser - open `/onboarding` on a new server, reach the step Plugins, look at the whole window

**C5** - Three panels registered out of order give three pages by `order`; one whose plugin is off gives none (AC 5)
Proof: run window | ✓ one page for each panel by order

**C6** - 0 files of `plugins/core/src/ui/**/onboarding*` have, in quotes, the id or the package of another plugin (`HARNESS_PROVIDERS_API` is a contract of the core and may be there), and 0 files copy the template of the wizard (AC 5, 6)
Proof: run server | ✓ the window names no plugin and copies no wizard

**C7** - `complete()` runs once for two presses, in the injector of the plugin; `false` and a rejection keep the page and what was typed; `true` moves (AC 7)
Proof: run window | ✓ the step decides whether the page moves

**C8** - While it waits, Back and Next are disabled and the content is `inert` (AC 7)
Proof: run window | ✓ nothing can be changed while a step works

**C9** - After a move the focus is on the region of the content, named by the title; the three names are in the accessibility tree and one has `aria-current="step"` (AC 8)
Proof: run window | ✓ focus and names of the steps

**C10** - Choosing English changes title, buttons and content, keeps a typed value, and calls `saveGeneral` with `language: "en"` (AC 9)
Proof: run window | ✓ language keeps what was typed

**C11** - The window is always dark, with no theme selector, while the page of the person stays as it is (AC 10)
Proof: run window | ✓ the window is always dark, with no theme selector

**C12** - The step matches `design/pictures/10-plugins-1440-dark.png` (AC 11)
Proof: browser - open the step on a new server, save `10-plugins-1440-dark.running.png`

**C13** - A plugin with no block is not listed; an information one that is off is not listed; both lists are in the order of the manifests (AC 11)
Proof: run window | ✓ lists what the manifests declare

**C14** - The manifests of the repository declare exactly the 12 information and 8 optional plugins of the plan, 3 of them ticked, each with both languages within the limits (AC 12)
Proof: run server | ✓ manifests of the onboarding

**C15** - The texts of browser, voice and remote say download, the one of office says LibreOffice, in both languages, and the other four neither (AC 13)
Proof: run server | ✓ a plugin that downloads says so

**C16** - Switches at the start: off and `selected` is on; off and not `selected` is off; on is on; after `done`, off and `selected` is off (AC 14)
Proof: run window | ✓ what the switches start with

**C17** - Moving a switch makes no request (AC 15)
Proof: run window | ✓ a switch is only a choice

**C18** - Next asks for the plugins that differ and no other, one at a time (AC 16)
Proof: run window | ✓ turns on only what differs, one at a time

**C19** - The plugin in progress matches `design/pictures/11-plugins-busy-1440-dark.png` (AC 16)
Proof: browser - hold the answer of the second plugin, save `11-plugins-busy-1440-dark.running.png`

**C20** - One refused: the others are done, the page stays, the reason is under that row; Next asks only for it; the switch put back moves the page with no request (AC 17)
Proof: run window | ✓ a refused plugin holds the page

**C21** - The refused plugin matches `design/pictures/12-plugins-refused-1440-dark.png` (AC 17)
Proof: browser - make the server refuse one, save `12-plugins-refused-1440-dark.running.png`

**C22** - A block with no `title.en`, with a text of 200 characters, that is a list, or empty is absent, the plugin loads, and there is one warning with its name (AC 18)
Proof: run server | ✓ ignores an invalid onboarding block

**C23** - `""`, `done` and `workspaces.onboarding` are stored and read back after a restart; `Step 2`, `../x`, 65 characters and a number are refused with 400 and store nothing; a device with limited access gets 403; an old row reads `""` (AC 19)
Proof: run server | ✓ progress of the onboarding

**C24** - At 390 the step matches `design/pictures/10-plugins-390-dark.png`, with no horizontal scroll (AC 20)
Proof: browser - touch screen of 390x844, save `10-plugins-390-dark.running.png`

**C25** - In dark the step matches `design/pictures/10-plugins-1440-dark.png` (AC 21)
Proof: browser - the default dark state, save `10-plugins-1440-dark.running.png`

**C26** - In English the step matches `design/pictures/10-plugins-en-1440-dark.png` (AC 22)
Proof: browser - choose English below the card, save `10-plugins-en-1440-dark.running.png`

**C27** - `GET /plugins` of a real server gives the block of the voice plugin, which is off; with a credential configured and none sent, 401 (AC 23)
Proof: run path | ✓ plugins that are off say how they are shown

### S2 - The default provider

**C28** - While Claude Code is asked, the step matches `design/pictures/01-provider-checking-1440-dark.png` and the option of the key can be chosen (AC 24)
Proof: browser - hold the answer of `GET /cli`, save `01-provider-checking-1440-dark.running.png`

**C29** - Installed and signed in: chosen, turned on, models read, the first one chosen; with another option already chosen, nothing is turned on (AC 25)
Proof: run provider | ✓ chooses Claude Code when it is ready

**C30** - Ready matches `design/pictures/02-provider-cli-ready-1440-dark.png` (AC 25)
Proof: browser - the program of test signed in, save `02-provider-cli-ready-1440-dark.running.png`

**C31** - Absent matches `design/pictures/03-provider-cli-absent-1440-dark.png`; Copy copies the command (AC 26)
Proof: browser - a `PATH` with no program, press Copy, save `03-provider-cli-absent-1440-dark.running.png`

**C32** - Signed out matches `design/pictures/04-provider-cli-signed-out-1440-dark.png` (AC 27)
Proof: browser - the program of test signed out, save `04-provider-cli-signed-out-1440-dark.running.png`

**C33** - Absent, signed out, to renew, no answer and no model each give their text and cannot be chosen; "Check again" asks again and, once ready, chooses it (AC 26, 27)
Proof: run provider | ✓ states of Claude Code

**C34** - Empty name, address and key and an address with a user mark their fields, focus the first and call nothing, by Test and by Next (AC 28)
Proof: run provider | ✓ required fields before any call

**C35** - The empty key matches `design/pictures/05-provider-key-empty-1440-dark.png` (AC 28)
Proof: browser - press Test with no key, save `05-provider-key-empty-1440-dark.running.png`

**C36** - The test sends address, type and key to `POST /providers/models` and nothing else is called; one model is chosen, two are not; no list gives a text field (AC 29)
Proof: run provider | ✓ the test stores nothing

**C37** - Testing and connected match `design/pictures/06-provider-testing-1440-dark.png` and `design/pictures/08-provider-connected-1440-dark.png` (AC 29)
Proof: browser - a local provider that waits and then lists 214 models, save `06-provider-testing-1440-dark.running.png` and `08-provider-connected-1440-dark.running.png`

**C38** - Each of the 5 reasons gives its own text (AC 30)
Proof: run provider | ✓ one text for each reason

**C39** - The refused test matches `design/pictures/07-provider-refused-1440-dark.png` (AC 30)
Proof: browser - a local provider that answers 401, save `07-provider-refused-1440-dark.running.png`

**C40** - `listProviderModels` gives `status` 401, 403 and 500, `timedOut`, and neither when the address is not reached; an address with a user is refused with 400; the key is in no field of the answer; a device with limited access gets 403 on the route, as today (AC 30, 34)
Proof: run server | ✓ the listing says why it failed
Proof: `npx vitest run tests/integration/server/remote-device-routes.test.ts`

**C41** - A change of address, type or key drops the test, its models and an answer on its way (AC 31)
Proof: run provider | ✓ a change drops the test

**C42** - Next with no test runs it and stays; with the test and no model it stays and marks the model (AC 32)
Proof: run provider | ✓ next asks for what is missing

**C43** - Order of the calls of Next: test the model with the values of the form before storing anything, create off, turn on, set the default, turn Claude Code off when this window turned it on; a refused model stores nothing; the chosen model is first and the only one on for a new provider; leaving while Claude Code is asked or turned on turns it off when the answer arrives; the window keeps Claude Code after Next with it and turns it off when a key is chosen; "Back to Settings" turns off a Claude Code turned on here (AC 33, 35)
Proof: run provider | ✓ stores, tests, turns on, sets the default

**C44** - The saving state matches `design/pictures/09-provider-saving-1440-dark.png` (AC 33)
Proof: browser - hold the answer of the model, save `09-provider-saving-1440-dark.running.png`

**C45** - On a real server: after a refused model `GET /ai/providers` has no provider and `GET /providers` one, off; after a good one the default is it; the key is in no file of the data folder outside the encrypted store, in no log line, in no answer, and in neither storage of the browser nor the state of the step after the save (AC 33, 34)
Proof: run path | ✓ the key is stored once and a refused provider is not offered
Proof: run provider | ✓ the key does not outlive the save

**C46** - With a provider stored, the step starts from the default, shows no key, says that one is kept, tells the model with the values of the form and changes the provider, without turning it off first; its records keep names, limits and switches, the chosen one turns on and newly listed ones are added off (the rule of Settings); a slow list never overwrites what was typed; a failed list is told and no provider is created until it answers; one stored and off is picked up after a reload, with a `PUT` and no `POST` (AC 36)
Proof: run provider | ✓ starts from the provider that exists

### S3 - The first workspace

**C47** - The name follows the folder until it is typed, also on Windows paths; with no folder nothing is called and the field is marked and focused; a chosen folder that does not exist lists the nearest folder that exists, keeps the message and creates a new folder there (the new-workspace dialog too); the empty, filled and choosing states match `design/pictures/13-workspace-empty-1440-dark.png`, `design/pictures/14-workspace-filled-1440-dark.png` and `design/pictures/15-workspace-choosing-1440-dark.png` (AC 37)
Proof: run workspace | ✓ the name follows the folder
Proof: browser - the three states, save `13-workspace-empty-1440-dark.running.png`, `14-workspace-filled-1440-dark.running.png` and `15-workspace-choosing-1440-dark.running.png`

**C48** - Create stores the mode, then creates, then gives `/workspace/<id>`; a folder that is a workspace gives its id; Skip stores and creates nothing and gives the workspace in use or `/home` (AC 38, 40)
Proof: run workspace | ✓ creates or skips

**C49** - 403, 400 and 500 give their texts under the field and keep what was typed; the first matches `design/pictures/16-workspace-refused-1440-dark.png` (AC 39)
Proof: run workspace | ✓ says why the folder was refused
Proof: browser - type `/etc`, save `16-workspace-refused-1440-dark.running.png`

**C50** - The mode starts at the stored one, or `edits`; the text below follows the choice; the 4 modes have the names of the chat (AC 41)
Proof: run workspace | ✓ the approval mode starts right

**C51** - The specs of the dialog pass without a change of what they assert, and both screens draw the one component (AC 42)
Proof: run workspace | ✓ the dialog draws the shared folder browser

### S4 - The first start

**C52** - Table-driven over 7 cases. Empty and no provider opens the window; empty and a provider, `done` with no provider, settings unreadable, providers unreadable, and no `required` step on open Home; a stored step opens the window with a provider listed too. With `done` no provider is asked for; Home decides as soon as the general settings answer, `done` first without waiting for plugins or providers, and a general settings read that never answers leads Home after the time limit; when a first run's general settings answer later in the same page load, the window still opens if the person stayed on Home and touched nothing, and never for `done` or after a touch or another page; the window shows a spinner in the card meanwhile (AC 43, 44, 45, 46, 47)
Proof: run first | ✓ when the window opens

**C53** - It starts at the stored step, and at the first with an id that no panel has; the first id is stored before `complete()` of the first step, each next one when its page is shown by Next, none by Back (AC 45, 48)
Proof: run window | ✓ where it continues and what it stores

**C54** - Progress refused with 403 leads to Home and never holds the person, also when the stored step is the one shown; a 403 on Skip or finish leaves and Home stays Home in the same page load (AC 47)
Proof: run window | ✓ never holds a person who cannot store

**C55** - `done` is stored before the address changes, when finished and when skipped; refused (not 403), the page stays with its text and the next press tries again, creating no second workspace (AC 49)
Proof: run window | ✓ done is stored before leaving

**C56** - The row of Settings opens the window at step 1, "Back to Settings" goes back, and nothing about progress is stored; leaving replaces the window in history, a window kept alive by the router opens again at step 1 with the real router, and old text, typed values and opened browsers do not come back; it matches `design/pictures/17-reopened-1440-dark.png` (AC 50)
Proof: run first | ✓ the row of settings opens it again
Proof: browser - press Open in Settings, General, save `17-reopened-1440-dark.running.png`

**C57** - On a new server with an empty data folder: the three steps end in the chat of the new workspace, which has the default provider; after a restart `/` opens Home; closed at step 2, `/` opens step 2 (AC 51)
Proof: run path | ✓ what the three steps store survives a restart
Proof: walk - the whole path in the browser on the demo server, once with the program of test and once with the local provider, a restart, and once closing at step 2

**C58** - Nothing stored gives dark with the system in light and keeps dark while the system changes and the app runs; stored `system` follows the system while it runs; stored `light` gives light and keeps it; the onboarding is dark in the three; the first paint reads the stored theme and `color-scheme` is owned by the palette class on the root, never by body (AC 52)
Proof: run theme | ✓ defaults to dark when nothing is stored, with the system in light
Proof: run theme | ✓ follows the system when system was stored
Proof: run theme | ✓ keeps light when light was stored
Proof: run theme | ✓ stores system and follows it when chosen, and keeps light and dark as chosen
Proof: run window | ✓ the window is always dark, with no theme selector
**C59** - The brand is inside the card, centred above the step bar, 24 to 32 px above it, with the same look (logo 56, name 24 px 600) in the three steps at 1440x900; one line (logo 32) only by the size of the window (lower than 880 px), never by the step; the card top and brand position are aligned the same way in the three steps at 1440x900 (top 32, logo y 61), at 1920x1200 (top 182, logo y 211), at 2560x1440 (top 256, logo y 285), and 390x844 stays at top 32 with the one-line brand; on a big window the top grows as `max(32px, (height - tallest) / 2)`: 836 px at the 14 px text and 928 px at the 16 px text from 2400 px wide, with no scroll (AC 53)
Proof: run window | ✓ the brand is inside the card, above the steps


### S5 - The work folder and the global folder

**C60** - The "Work folder" field of step 3 starts at the stored setting or `workdocs/ai`, is editable and matches `design/pictures/18-workspace-work-folder-1440-dark.png` (AC 54, AC 65)
Proof: run workspace | ✓ the work folder starts at the stored value
Proof: browser - open step 3 on a new server, save `18-workspace-work-folder-1440-dark.running.png`

**C61** - Create stores `workFolder` before the approval mode before creating the workspace; a `400` keeps the page, shows the text under the field, focuses it and creates no workspace (AC 55)
Proof: run workspace | ✓ stores the work folder before creating the workspace
Proof: run workspace | ✓ says why the work folder was refused

**C62** - `PUT /workspace-settings` accepts a relative `workFolder` and answers `400` with nothing stored for absolute, drive prefix, `.`, `..` and empty segments (AC 56)
Proof: run folders | ✓ refuses an invalid work folder with 400 and stores nothing
Proof: run folders path | ✓ refuses a limited device with 403 and allows a full one

**C63** - The system prompt of a conversation of a workspace names the absolute work folder for documents, plans and specs (AC 57)
Proof: run folders | ✓ names the work folder in the workspace prompt section

**C64** - A skill under `<workspace>/<workFolder>/skills` of the server workspace root (or its `.git` project root) is listed in the `project` layer and loaded, with the same trust and scope as `.harness/skills`; no skill of another registered workspace enters the catalog; a setting change appears without a restart (AC 58)
Proof: run folders | ✓ discovers skills of the work folder in the project layer
Proof: run folders | ✓ H4 takes work-folder skills only from the server root, like .harness/skills

**C65** - The work folder is not created when the workspace is created or the setting is saved, and exists after the first `fs_write` (AC 59)
Proof: run folders | ✓ creates the work folder on the first write and not before

**C66** - The global folder resolves `HARNESS__HOME` then the stored choice then `~/.decaf-harness`, and every reader uses it through the owner; with the variable set the state is read-only; a missing `HARNESS__HOME` folder is created and stops only when it cannot be created or is not a folder (AC 60)
Proof: run folders | ✓ resolves the folder in the order env then choice then default
Proof: run folders | ✓ only the home owner builds the path of the harness home or reads HARNESS__HOME
Proof: run folders | ✓ prints the folder of the stored record through the real command, without copying or writing
Proof: run folders | ✓ F3 creates a missing HARNESS__HOME folder; stops only when it is not a folder or cannot be created

**C67** - `PUT /harness-home` stores a valid new, empty or earlier folder with `restartRequired: true` and the roots it was checked against, refuses empty, relative, non-empty, inside a workspace, server folder or persistence root, nested and protected paths with `400` and stores nothing, keeps the pending folder from workspaces, and asks the approval check; `GET`/`PUT /harness-home` answer `401` without the credential, `403` to a limited device and `200` to a full one (AC 61, AC 64)
Proof: run folders | ✓ chooses a new folder only when it is new or empty and not inside a workspace
Proof: run folders | ✓ M2 stores the roots checked with the choice and the start uses them
Proof: run folders | ✓ M2 refuses the server root and the persistence root, and protects the pending folder from workspaces
Proof: run folders path | ✓ refuses a limited device with 403 and allows a full one
Proof: run folders path | ✓ reads the home state and refuses a missing credential with 401
Proof: run folders path | ✓ refuses an invalid folder with 400 and stores nothing
Proof: run folders path | ✓ answers 200 and waits for a restart when a valid folder is chosen
Proof: run folders path | ✓ M2 refuses a folder inside the persistence root
Proof: run folders path | ✓ M6 asks the approval credential before changing the folder

**C68** - The next start, under one exclusive lock, copies the content keeping file, directory and link entries and modes, rewrites links into the source, verifies type, mode, size, stream SHA-256 and link target, records ready before the switch, then renames into place and uses the new folder; the old folder stays; sockets and FIFOs are skipped with one warning (AC 62)
Proof: run folders | ✓ copies the content keeping modes and verifies it before using the new folder
Proof: run folders | ✓ H1 one start at a time: a second server waits, re-reads the record and uses the same folder
Proof: run folders | ✓ H1 does not switch while another live server uses the old folder
Proof: run folders | ✓ M1 records the staging folder before the copy and records ready before the switch
Proof: run folders | ✓ M1 uses the new folder after the ready record, and state answers the folder in use
Proof: run folders | ✓ M3 rewrites absolute links into the source to the target and leaves outside links
Proof: run folders | ✓ M4 removes the staging folder the record names, only after checking it
Proof: run folders | ✓ L1 hashes a file larger than 2 GiB by stream
Proof: run folders | ✓ L2 skips sockets and FIFOs with one warning

**C69** - A failed or interrupted copy keeps the old folder in use, records the reason code (never overwriting a newer active) and leaves the new folder unused and the old content intact; the next start removes the recorded staging folder; a cut, empty, unreadable or newer record, or a missing recorded folder, stops the start without creating an empty folder or new key (AC 63)
Proof: run folders | ✓ keeps the old folder when the copy fails or is interrupted
Proof: run folders | ✓ L3 keeps only the reason code in the state and record
Proof: run folders | ✓ H6 stops on a cut, empty, unreadable or newer record without overwriting it
Proof: run folders | ✓ H6 stops when the recorded folder is missing instead of creating an empty one
Proof: run folders path | ✓ the server killed in the middle of the copy keeps the old folder
Proof: run folders path | ✓ H6 stops the start on a cut record without creating the default folder

**C70** - `GET /harness-home` answers `{ home, source, readOnly, pending, restartRequired, error, errorPath, setsAsideEarlier, defaultHome }` for every state, with `home` from the folder in use (AC 64)
Proof: run folders | ✓ reports the state of the global folder
Proof: run folders | ✓ M1 uses the new folder after the ready record, and state answers the folder in use
Proof: run folders | ✓ M5 allows going back to an earlier folder and sets its old content aside beside it

**C71** - The global folder row of step 3 matches `design/pictures/18-workspace-work-folder-1440-dark.png`, `design/pictures/19-global-folder-open-1440-dark.png`, `design/pictures/20-global-folder-refused-1440-dark.png`, `design/pictures/21-global-folder-readonly-1440-dark.png` and `design/pictures/22-global-folder-restart-1440-dark.png` (AC 65)
Proof: browser - open step 3 with the row closed, open, refused, read-only by the environment variable and waiting for a restart, save `18-workspace-work-folder-1440-dark.running.png`, `19-global-folder-open-1440-dark.running.png`, `20-global-folder-refused-1440-dark.running.png`, `21-global-folder-readonly-1440-dark.running.png` and `22-global-folder-restart-1440-dark.running.png`

**C72** - The global folder row of Settings, General matches `design/pictures/23-settings-global-folder-closed-1440-light.png`, `design/pictures/23-settings-global-folder-closed-1440-dark.png`, `design/pictures/24-settings-global-folder-open-1440-light.png`, `design/pictures/24-settings-global-folder-open-1440-dark.png`, `design/pictures/25-settings-global-folder-readonly-1440-light.png` and `design/pictures/25-settings-global-folder-readonly-1440-dark.png` (AC 66)
Proof: browser - open Settings, General in light and dark with the row closed, open and read-only, save `23-settings-global-folder-closed-1440-light.running.png`, `23-settings-global-folder-closed-1440-dark.running.png`, `24-settings-global-folder-open-1440-light.running.png`, `24-settings-global-folder-open-1440-dark.running.png`, `25-settings-global-folder-readonly-1440-light.running.png` and `25-settings-global-folder-readonly-1440-dark.running.png`

**C73** - The desktop shell lines say how door 2 `home` follows the owner and how the opening window shows the stop message of the start, and the row component draws its closed, open, read-only, refused, loading, read-failure, waiting-for-restart, earlier-folder and unsaved states with focus back on "Alterar" (AC 67)
Proof: run home row | ✓ draws the global folder row closed and open
Proof: run home row | ✓ shows the read-only state set by the environment variable
Proof: run home row | ✓ says that a saved change waits for a restart
Proof: run home row | ✓ shows the reason of a refused folder and of a failed copy
Proof: run home row | ✓ finding 8: has no Change while loading, shows Try again after a read failure and never sends an empty path
Proof: run home row | ✓ focus: returns to Change after Save and after Cancel
Proof: run home row | ✓ M5 says the older content of an earlier folder is kept beside it
Proof: run home row | ✓ finding 15: says a typed folder was not saved before leaving the row
Proof: `grep -q "door 2" workdocs/ai/reports/onboarding-lines-folders.md`

**C74** - One start at a time: the resolution, copy and switch run under one exclusive lock beside `home.json` whose owner is written atomically and whose dead-lock recovery runs under an exclusive `.claim` (two starts over a dead lock never overlap; an empty lock is claimed after a short grace); a second server waits a bounded time, re-reads the record and uses the same folder; a failure never overwrites a newer active; a live lease blocks the switch only when it uses the folder being left (H1, F1, F5, N2)
Proof: run folders | ✓ H1 one start at a time: a second server waits, re-reads the record and uses the same folder
Proof: run folders | ✓ H1 does not switch while another live server uses the old folder
Proof: run folders | ✓ F1 two concurrent starts over a dead lock never overlap across 200 rounds
Proof: run folders | ✓ F5 recovers an empty lock file after the short grace
Proof: run folders | ✓ N2 a live lease on an unrelated folder does not block the switch

**C75** - Protected places include the folder in use, the pending one, the earlier folders of the record and the config folder of `home.json`; they are refused as workspace, to file tools and confined commands, also through a link; a stored active folder passes the same guards, including a record carrying `staging` before anything is renamed or used (H2, H3, F2)
Proof: run folders | ✓ H2 protects the config folder and checks the stored active folder
Proof: run folders | ✓ H3 guards the folder in use, the pending one and the earlier folders as protected places
Proof: run folders | ✓ F2 validates a record with a staging field before renaming or using its folder
Proof: run folders path | ✓ H2/H3 refuses the config folder, its parent and the folder in use as workspaces

**C76** - A cut, empty, unreadable or newer record, or a missing folder the record names, stops the start with a clear message naming the file or folder and the two ways out; no empty folder or new key is created and the record is not overwritten; an absent record is the normal first run; a missing `HARNESS__HOME` folder is created and stops only when it cannot be created or is not a folder (H6, F3)
Proof: run folders | ✓ H6 stops on a cut, empty, unreadable or newer record without overwriting it
Proof: run folders | ✓ H6 stops when the recorded folder is missing instead of creating an empty one
Proof: run folders | ✓ F3 creates a missing HARNESS__HOME folder; stops only when it is not a folder or cannot be created
Proof: run folders path | ✓ H6 stops the start on a cut record without creating the default folder

**C77** - Copy, verify, record ready, switch: the record names the staging folder before the copy and the new folder before the switch; state answers the folder in use; the choice stores the roots checked; one validation function serves choice and start; server root and persistence root are checked; a steady-state record takes no lock and works with a read-only config folder (M1, M2, F4)
Proof: run folders | ✓ M1 records the staging folder before the copy and records ready before the switch
Proof: run folders | ✓ M1 uses the new folder after the ready record, and state answers the folder in use
Proof: run folders | ✓ M2 stores the roots checked with the choice and the start uses them
Proof: run folders | ✓ M2 refuses the server root and the persistence root, and protects the pending folder from workspaces
Proof: run folders | ✓ F4 starts from a steady record with a read-only config folder without a lock
Proof: run folders path | ✓ M2 refuses a folder inside the persistence root

**C78** - After the move, links into the source point into the target and outside links stay; the staging path is recorded and the next start removes only that verified staging folder; files over 2 GiB hash by stream; sockets and FIFOs are skipped with one warning (M3, M4, L1, L2)
Proof: run folders | ✓ M3 rewrites absolute links into the source to the target and leaves outside links
Proof: run folders | ✓ M4 removes the staging folder the record names, only after checking it
Proof: run folders | ✓ L1 hashes a file larger than 2 GiB by stream
Proof: run folders | ✓ L2 skips sockets and FIFOs with one warning
Proof: run folders path | ✓ the server killed in the middle of the copy keeps the old folder

**C79** - An earlier folder named by the record may be chosen again; its older content is set aside beside it as `<folder>.previous-<date>`, never deleted, the current content is copied there, the row says so in one line in both languages, and any other non-empty folder stays refused (M5)
Proof: run folders | ✓ M5 allows going back to an earlier folder and sets its old content aside beside it
Proof: run home row | ✓ M5 says the older content of an earlier folder is kept beside it

**C80** - The server gives the reason code and the screen writes the text; skill roots refresh only when the root list changed and watchers of roots that left are closed (L3, L4)
Proof: run folders | ✓ L3 keeps only the reason code in the state and record
Proof: run folders | ✓ refreshes only when the root list changed and closes the watchers of roots that left

**C81** - Every reader of the harness home asks the owner: providers CLI profiles, files extras, gen-ui engines, creator console and `harness config` take the owner's folder (`harness config` reads the record without copying or writing); the structure test refuses `.decaf-harness` and `HARNESS__HOME` outside the owner (H5, L5, F6)
Proof: run folders | ✓ only the home owner builds the path of the harness home or reads HARNESS__HOME
Proof: run folders | ✓ prints the folder of the stored record through the real command, without copying or writing

**C82** - `PUT /harness-home` asks the same approval check as widening the approval mode: configured credential, PIN when on, this computer as it is when neither (M6)
Proof: run folders path | ✓ M6 asks the approval credential before changing the folder

**C83** - The global folder row has no "Change" while loading, shows "Try again" after a read failure, never sends an empty path, says a typed folder was not saved before leaving the row, focuses "Change" after Save and Cancel, writes failure text from the code and shows the earlier-folder line (screens findings 8, 15, focus of 9)
Proof: run home row | ✓ finding 8: has no Change while loading, shows Try again after a read failure and never sends an empty path
Proof: run home row | ✓ finding 15: says a typed folder was not saved before leaving the row
Proof: run home row | ✓ focus: returns to Change after Save and after Cancel
Proof: run home row | ✓ M5 says the older content of an earlier folder is kept beside it

**C84** - The folder record lock uses the shared file lock protocol: the owner is written atomically, a dead lock is recovered only under an atomic `.claim`, two starts over a dead lock never overlap across 200 rounds, and an empty lock is claimed after a short grace (F1, F5)
Proof: run folders | ✓ F1 two concurrent starts over a dead lock never overlap across 200 rounds
Proof: run folders | ✓ F5 recovers an empty lock file after the short grace

**C85** - A record carrying `staging` passes the same folder guards and known-active rule before anything is renamed, removed or used (F2)
Proof: run folders | ✓ F2 validates a record with a staging field before renaming or using its folder

**C86** - A missing `HARNESS__HOME` folder is created at start; the start stops only when it cannot be created or is not a folder; the missing-folder stop is only for the folder the record names (F3)
Proof: run folders | ✓ F3 creates a missing HARNESS__HOME folder; stops only when it is not a folder or cannot be created

**C87** - A steady-state record starts without a lock and works with a read-only config folder (F4)
Proof: run folders | ✓ F4 starts from a steady record with a read-only config folder without a lock

**C88** - `harness config` prints the folder in use read from the stored record by the real command without copying or writing; a live lease blocks only when it uses the folder being left; browser folders never default to the current folder (F6, N2, N7)
Proof: run folders | ✓ prints the folder of the stored record through the real command, without copying or writing
Proof: run folders | ✓ N2 a live lease on an unrelated folder does not block the switch
Proof: run folders | ✓ never defaults to the current folder

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `PUT /general-settings` statuses (3) | 200 C23 · 400 C23 · 403 C23 | - |
| `GET /plugins` statuses (2) | 200 C27 · 401 C27 | - |
| `POST /providers/models` statuses (3) | 200 C40 · 400 C40 · 403 C40 | - |
| one-way doors (5) | progress C23 · step of a plugin C7 · block of the manifest C22 · region of the library C1 · global folder choice C68 | - |
| `PUT /workspace-settings` statuses (3) | 200 C61 · 400 C62 · 403 C62 | - |
| `GET /harness-home` statuses (3) | 200 C70 · 401 C67 · 403 C67 | - |
| `PUT /harness-home` statuses (3) | 200 C67 · 400 C67 · 403 C67 | - |
| resolution order of the global folder (3) | env C66 · choice C66 · default C66 | - |
| choice refusals (6) | empty C67 · relative C67 · not empty C67 · inside a workspace C67 · nested C67 · protected C67 | - |
| copy entries (3) | file C68 · directory C68 · link C68 | - |
| copy failures (2) | failed C69 · interrupted C69 | - |
| workFolder refusals (5) | absolute C62 · drive C62 · dot C62 · dotdot C62 · empty segment C62 | - |
| work folder effect (3) | prompt C63 · skills C64 · first write C65 | - |
| source controls: step 3 global row (5) | closed C71 · open C71 · refused C71 · read-only C71 · restart C71 | - |
| source controls: settings global row (3) | closed C72 · open C72 · read-only C72 | - |
| values of `onboarding` (4) | empty C52 · step C52 · done C52 · unknown step C53 | - |
| hooks of a step (4) | complete C7 · action C36 · status C37 · leave C48 | - |
| states of Claude Code (7) | asking C28 · ready C29 · absent C33 · signed out C33 · to renew C33 · no answer C33 · no model C33 | - |
| reasons of a refused test (5) | C38, table-driven over all 5 | - |
| kinds of model list (3) | one C36 · many C36 · none given C36 | - |
| optional plugins (8) | C14, table-driven over all 8 | - |
| information plugins (12) | C14, table-driven over all 12 | - |
| reasons of a refused folder (3) | 403 C49 · 400 C49 · other C49 | - |
| approval modes (4) | C50, table-driven over all 4 | - |
| gestures of the window (6) | Next C7 · Back C9 · language C10 · theme C11 · Skip C48 · Back to Settings C56 | - |
| gestures of step 1 (6) | choose C33 · Check again C33 · Copy C31 · Test C36 · type a field C41 · choose a model C42 | - |
| gestures of step 2 (1) | switch C17 | - |
| gestures of step 3 (4) | Choose C47 · Use this folder C47 · type C47 · choose the mode C50 | - |
| states drawn (17) | 01 C28 · 02 C30 · 03 C31 · 04 C32 · 05 C35 · 06 C37 · 07 C39 · 08 C37 · 09 C44 · 10 C12 · 11 C19 · 12 C21 · 13 C47 · 14 C47 · 15 C47 · 16 C49 · 17 C56 | - |
| theme default (4) | nothing stored -> dark C58 · stored system C58 · stored light C58 · onboarding dark in the three C58 | - |
| brand inside the card (2) | position inside the card C59 · one line on a low window C59 | - |

## Swept

- validation: C22, C23, C34, C62, C67
- failure modes: C20, C38, C43, C49, C54, C55, C61, C69
- idempotency: C7, C43, C48, C55, C66
- authorization: C23, C27, C40, C54, C67
- concurrency: C7, C41, C69
- data lifecycle: C23, C45, C57, C68
- dependency failure: C33, C38, C52, C69
- state transitions: C7, C52, C53, C55, C57, C66, C68
- observability: C22, C45, C70

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** C57 in the browser on the demo server (built page build/onboarding-s4, harness from built lib/esm, isolated temp data folders, local fake claude and a local OpenAI-compatible provider): first start at `/` opens `/onboarding` at step 1 (progress `providers.onboarding`); Next shows Plugins (`core.onboarding`); Next shows Your first workspace (`workspaces.onboarding`); Create and start ends at `/workspace/<id>` with progress `done` and the default provider (claude-cli once, local-demo with a key once); after a restart `/` opens Home. Closed at step 2, `/` opens step 2 again (same server and after a restart); Skip at step 3 stores `done` and opens Home; an install with a provider listed opens Home and stores nothing (also after a reload), and a typed `/onboarding` counts as reopened (Back to Settings, progress still empty). Reopened from Settings > General opens step 1 with Back to Settings and keeps `done`. The theme matrix (nothing stored with the system in light gives dark; stored system follows the system; stored light gives light; stored dark gives dark; the onboarding is dark in all and Back to Settings restores the person's theme) and the keyboard path of SPEC §8 (focus on the region named Plugins, 8 switches, Back, Next, Language; Escape closes the language menu and never the window) were walked too. 0 console errors of the application in the onboarding (the workspace chat page logs one pre-existing 404 of `/sessions/<id>/commands`).
