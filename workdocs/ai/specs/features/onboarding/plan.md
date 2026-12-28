# First-run onboarding

**Approved**: 2026-12-27 - user: "layout ta ok"; "conclui tudo que a gente conversou aqui. Spec e a implementação"

## Problem

A fresh install opens at an empty Home. No AI provider exists, so no message can be sent, and nothing in the application says so or leads to the place that fixes it: the person has to find Settings, Providers, add one, test it, turn a model on, make it the default, then find out which plugins exist and create a workspace. Whoever installs the desktop package, with no repository and no document at hand, pays for it on the first minute. The request gives no numbers.

When this ships, the first start shows one window with three steps (default provider, plugins, first workspace) and ends in the chat with everything that a first message needs.

## Shape

This reuses the paged wizard of the library, the panel and slot contract of the plugins (`@panel`, `registerPanelSlots`), the routes and services that already keep each piece of data, and the folder browser of the new workspace window. The rules that change an outcome run in services with no screen in them (`DcfHarnessOnboardingService` and one service for each step), in the reader of the general settings and in the plugin loader, all reached by unit tests.

1. the person opens the application at `/` -> `src/frontend/src/app/guards/onboarding.guard.ts` (new) - guard of Home, asks one question and obeys the answer
2. `DcfHarnessOnboardingService` (new) - the one owner of "does it show": reads the field `onboarding` (door 1) and, when it is empty, whether a provider is listed
3. `OnboardingPageModel` (new) - the route `/onboarding`, with no menu and no header, draws the window of the core plugin
4. `DcfHarnessOnboardingComponent` (new) - mounts the library's `DcfCrudWizardComponent` (exists) with one page for each panel of the slot `onboarding.step` (door 2), in their order
5. `DcfHarnessProvidersOnboardingService` (new) - step 1, in the providers plugin: tests, stores the provider and sets the default through `PROVIDERS_TRANSPORT` and `CLI_TRANSPORT` (both exist)
6. `DcfHarnessOnboardingPluginsService` (new) - step 2, in the core plugin: reads what each manifest declares (door 3) from `DcfHarnessNoticesService` (exists) and turns the chosen plugins on
7. `DcfHarnessWorkspacesOnboardingService` (new) - step 3, in the workspaces plugin: stores the approval mode in the general settings and creates the workspace by `POST /workspaces`
8. out: `onboarding` becomes `done` and the application opens at the address the last step gives

```mermaid
sequenceDiagram
    participant G as onboarding.guard.ts
    participant S as DcfHarnessOnboardingService
    participant M as OnboardingPageModel
    participant W as DcfHarnessOnboardingComponent
    participant Z as DcfCrudWizardComponent
    participant P as DcfHarnessProvidersOnboardingService
    participant L as DcfHarnessOnboardingPluginsService
    participant N as DcfHarnessNoticesService
    participant K as DcfHarnessWorkspacesOnboardingService
    G->>S: 1. does it show
    S-->>G: 2. yes or no
    G->>M: 3. /onboarding
    M->>W: 4. window, one page for each panel of the slot
    W->>Z: 4. pages, theme, gate
    Z->>W: 4. may the page change
    W->>P: 5. Next on step 1
    P-->>W: 5. stored, or stay with the reason
    W->>L: 6. Next on step 2
    L->>N: 6. each plugin that changed
    L-->>W: 6. turned on, or stay with the reason
    W->>K: 7. Create and start, or Skip
    K-->>W: 7. address to open
    W->>S: 8. done
```

**One owner for each decision**

| Decision | Owner |
| --- | --- |
| Does the onboarding show, and where it continues | `DcfHarnessOnboardingService`, over the field `onboarding` of `GeneralSettings` |
| Which steps exist, their order, texts and whether one can be skipped | the `@panel` of each plugin; the window names no plugin |
| May the page change | the step, by `complete()` of its hooks; the wizard only waits |
| Is a plugin shown in the onboarding, with a switch or as information, ticked at first, and its words | `decaf.plugin.onboarding` in the `package.json` of that plugin |
| Is a plugin on | the plugin loader, through `DcfHarnessNoticesService.setPluginEnabled` |
| Is a provider good to be the default | `DcfHarnessProvidersOnboardingService`; the calls and the credential rules stay in `ProvidersService` and `CliService` |
| Where a folder may be | `WorkspaceRegistry`, as today |

**How a step talks to the window.** A plugin lists a class with `@panel({ slot: "onboarding.step", title, description, order, component, props: { skippable?, required? } })` and, in its static `hooks`, the functions of `OnboardingStepHooks` (door 2). They run in the injector of the plugin (`runInInjectionContext`), so they may `inject`. The window draws the title, the text, the buttons, the extra button and the status line; the step draws only its content. `required` marks the step without which the window has no reason to open by itself: when no panel with it is on, the first start opens Home, so the core asks for no plugin by name.

**States of the wizard that matter to who builds it**

- `pageEvent` with `completed: true` is emitted before the gate answers: progress is stored only on `completed: false`, `direction: "next"`.
- `pages`, `children` and `startPage` are read once, when the wizard starts: the window mounts it only after the general settings, the first list of plugins (`DcfHarnessNoticesService.ready`) and the panels are there.
- The content of a page is destroyed when the page changes: what was typed lives in the service of the step, never in the component. The key typed is dropped when the provider is stored and when the window closes.
- The wizard validates a form: the window gives it `parentForm`, a `FormArray` with one empty group for each page. The steps validate themselves in the gate and mount no `ngx-decaf-crud-form`, which would be a form inside a form.
- A step is mounted by a small host of the core with the injector of its plugin, as the slots of the Workspace page are. A child of the wizard would receive its form inputs and miss that injector.

**Library.** By theme: badges become the bar, connectors hidden, step names kept for screen readers, `Back` hidden on the first page. By handler: the gate and the waiting. By `locale`: our own words for the buttons. One change is needed: a projected region in the row of buttons, `<ng-content select="[wizardActions]" />` between Back and Next, for "Test" and "Skip for now". Nothing else, and its template is not copied.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | the rule "the core names no slot" of the skill `harness-plugin` and of `plugins/core/AGENTS.md` becomes "the core names one, `onboarding.step`, since it owns that window"; the plugin mechanism (`plugins/core/src/ui/plugin/`) still names none |
| domain | the core plugin gets the class `CorePlugin` in `src/ui/plugin.ts`, as every other plugin, and enters the generated list; until now it was the only one with no class |
| domain | `ProviderModelsResult` also carries `status` and `timedOut`, as the other test results do, so that the screen says the reason in the language of the person; today it has only an English sentence |
| domain | the default theme of the application is dark (`DEFAULT_THEME_MODE` of `ThemeModeService`, passed to `provideDecafDarkMode` and painted by `index.html` before the app boots); a stored `light`, `dark` or `system` keeps its scheme; the onboarding window is always dark and has no theme selector (owner, 2026-12-27, 19:35) |
| domain | the folder browser of `harness-new-workspace-dialog` becomes a component of its own that the dialog and step 3 draw; the dialog does not change on the screen |
| stored data | one field in the general settings row; an old row reads empty, nothing to migrate |
| readers | `GET /general-settings`, `HarnessPreferencesService` and the General page (criterion 50); `GET /plugins` (criterion 23); `GET`/`PUT /harness-home` and `HarnessPreferencesService` (criteria 60 to 66) |
| domain | the work folder of a workspace (`WorkspaceSettings.workFolder`, default `workdocs/ai`) gets its owner: `src/backend/core/workspace/workFolder.ts` resolves `<workspace>/<workFolder>`, the `harness:workspace` prompt section names it, and the `project` skill layer discovers `<workspace>/<workFolder>/skills` of the server workspace root (and its `.git` project root), the same scope and trust as `.harness/skills`; the folder is created only by the first write of the AI |
| domain | the global folder of the harness has one owner: `src/backend/core/home/` owns the location (`locations.ts`: `HARNESS__HOME` > stored choice > `~/.decaf-harness`), protected places and record (`harnessHome.ts`): one exclusive lock beside `home.json`, lease of live servers, copy/verify/record ready/switch, earlier folders, and every reader resolves through `resolveHarnessHome()` or the `ctx.harnessHome` the owner gives plugins |
| documents | `plugins/core/AGENTS.md` and README, `plugins/providers/AGENTS.md`, `plugins/workspaces` README, the table of slots and the manifest of the skill `harness-plugin`, root `AGENTS.md` (the wizard and the block of the manifest), `PARITY.md`, `src/backend/core/AGENTS.md` (the home owner) |

```mermaid
erDiagram
    GeneralSettings
```

New: nothing but one field of `GeneralSettings`. One-way constraints: field name and values (door 1).

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Home : a provider is listed
    Empty --> Step : no provider, the window opens
    Step --> Step : Next, the id of the page shown is stored
    Step --> Step : closed and opened again
    Step --> Done : last step finished or skipped
    Done --> Home : every later start
    Done --> Reopened : button in Settings
    Reopened --> Done : nothing about progress is stored
```

**Skills to load**

| Skill | Who | Why |
| --- | --- | --- |
| `spec-lean` | implementer, reviewer | build and verify against these files |
| `harness-plugin`, with `references/{decorators,feature-end-to-end}.md` | both, every slice | panels, slots, manifest, plugin class |
| `harness-ui-components`, with its three references | both, every slice | place, name, folder and reuse of each component; the one menu |
| `harness-settings` | both, S1 and S4 | a field of the general settings and the row that reopens the window |
| `decaf-angular`, `decaf-angular-renderer`, `decaf-angular-pages` | both, S1 | page model, wizard drawn from definitions, handlers |
| `decaf-angular-styling`, `decaf-code-smells` | both | tokens, dark palette, no invented class |
| `decaf-angular-component`, `decaf-angular-testing` | both | component files and specs |
| `decaf-angular-route-access` | both, S4 | the guard of Home |
| `frontend-design`, `accessibility-audit` | both | the drawing, focus, names, contrast |
| `typescript`, `vitest` | implementer | services and server tests |
| `security-check` | implementer and reviewer of S2, and of S5 | the key: typed, tested, stored once, never kept; the global folder: its guards, modes, failure and permissions |
| `harness-settings` | both, S5 | the work folder field of the workspace settings, the row of the global folder in Settings |
| `harness-ui-components`, `decaf-angular-styling`, `decaf-angular-testing`, `frontend-design` | both, S5 | the field and the row component |

**Order**

| Slice | Leaves running | Needs | May run beside |
| --- | --- | --- | --- |
| S0 | the wizard with the region for actions, and the library in this repository | - | - |
| S1 | `/onboarding` by its address, with the window, language, theme and the step of the plugins, which really turns them on | S0 | - |
| S2 | step 1 in the same window: a default provider is set | S1 | S3 |
| S3 | step 3 in the same window: a workspace is created | S1 | S2 |
| S4 | the window opens by itself on the first start, continues where it stopped, and reopens from Settings | S2, S3 | - |
| S5 | the work folder of the workspace has its effect and a field in step 3; the global folder is shown, chosen and copied at the next start from onboarding and Settings | S4 | - |

While steps are missing, the bar has fewer parts and the last page says "Create and start": the whole window is compared with the drawing in S4, and each slice compares the content of its step. Until S4 finishing leads to Home and stores nothing about progress. Until then nobody is led to the window, so each slice can be committed alone. Two pieces of work of others touch the same files: `GeneralSettings` (slice S4 of `desktop-linux`) and the `package.json` of `plugins/terminal` and `plugins/agents`. Commit by path, read the file again before editing.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `PUT /general-settings` | `onboarding` | every field, `onboarding` included | `200`, `400`, `403` | the person at the computer or a device with full access; a limited device `403` |
| `GET /plugins` | - | each plugin, with `onboarding` when its manifest has it | `200`, `401` | as today, others `401` |
| `POST /providers/models` | as today | as today, with `status` and `timedOut` | `200`, `400`, `403` | as today, a limited device `403` |
| `PUT /workspace-settings` | `workFolder` (and the fields it has today) | every field of the workspace settings | `200`, `400`, `403` | as today: the person at the computer or a device with full access; a limited device `403` |
| `GET /harness-home` | - | `{ home, source, readOnly, pending, restartRequired, error, errorPath, setsAsideEarlier, defaultHome }` (`error` is a reason code) | `200`, `401`, `403` | the person at the computer or a device with full access; a limited device `403` |
| `PUT /harness-home` | `{ path }` | the same state, with `restartRequired: true` | `200`, `400`, `401`, `403`, `409`, `500`, `503` | the person at the computer or a device with full access; a limited device `403`; the same approval check as widening the approval mode (`ApprovalAccessService`: configured credential, PIN when on, this computer as it is when neither) |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Progress | `GeneralSettings.onboarding: string`, default `""`; `""` never opened, `"done"` finished, else the id of the panel to continue at, `/^[a-z][a-z0-9.-]{0,63}$/`; another value is `400` | a number of the step: it changes meaning when a plugin adds one. A boolean: after step 1 a provider exists, so "no provider" can no longer say that the window has to come back. Storage of the browser: the desktop app and the browser would ask twice |
| 2. Step of a plugin | slot `onboarding.step`; `interface OnboardingStepHooks { complete(): Promise<boolean>; action?(): Signal<{ label: string; busy: boolean; run(): void } \| null>; status?(): Signal<{ kind: "busy" \| "ok"; text: string } \| null>; leave?(): Promise<string>; closed?(): void }`; `props`: `skippable?: true`, `required?: true` (only `providers.onboarding`); ids and orders `providers.onboarding` 10, `core.onboarding` 20, `workspaces.onboarding` 30 | a new decorator or a registry of steps: `@panel` with `hooks` already carries both data and functions, and gives order, texts and life with the plugin |
| 3. Shown in the onboarding | `decaf.plugin.onboarding`: `{ "order": 10, "optional": true, "selected": true, "title": { "en": "Terminal", "pt": "Terminal" }, "description": { "en": "...", "pt": "..." } }`; no `optional` means information only, no `selected` means not ticked, absent block means not listed; `title.en` is required, at most 40 characters, a description at most 80; an invalid block is ignored with one warning | texts in the i18n of each plugin: the office plugin has no `src/ui`, and the texts have to exist while the plugin is off. A list in a component: the core would know the plugins |
| 4. Library | `<ng-content select="[wizardActions]" />` in the paged row of buttons of `ngx-decaf-crud-wizard`, between Back and Next, with no wrapper when nothing is projected | an input with a list of extra buttons: it needs a state, an event and a status for each, and the consumer already has components for them |
| 5. Global folder choice | one owner `harness-home` resolves the folder at start under one exclusive lock beside `home.json` (`$XDG_CONFIG_HOME/decaf-harness/home.json`, `%APPDATA%\decaf-harness\home.json`, `~/Library/Application Support/decaf-harness/home.json`): `HARNESS__HOME` (non-empty; created at start when missing and the field is then read only) wins, else the stored record `{ "version": 2, "home"?: string, "active"?: string, "staging"?: string, "history"?: string[], "checks"?: { allowedRoots, workspaces, serverRoot, persistenceRoot }, "lastError"?: { code, path?, at } }`, else `~/.decaf-harness`; an absent record is the normal first run; a cut, empty, unreadable or newer record, or a missing non-default folder the record names, stops the start with a message naming the file or folder and the two ways out (mount/restore, or `HARNESS__HOME`); a missing `HARNESS__HOME` folder is created at start and stops only when it cannot be created or is not a folder; `GET /harness-home` answers `home` from the folder in use and `{ home, source, readOnly, pending, restartRequired, error, errorPath, setsAsideEarlier, defaultHome }`; `PUT /harness-home` validates with the same function as the start (new or empty, or an earlier folder of `history`; not inside the config folder or a workspace, server root or persistence root; not nested with active, default, config folder or earlier folders; protected places; allowed roots), stores the roots checked and the pending folder in protected places; a second server waits a bounded time, re-reads the record and uses the same folder; no switch while another live server holds a lease on the folder being left; the content of `active` is copied to `home` through a staging folder whose path is recorded before the copy, verified (entry, type, mode, stream SHA-256, link target with links into the source rewritten to the target; sockets and FIFOs skipped with one warning), recorded ready, renamed into `home` and only then used, with every path that uses a folder passing one guard function (history/default/current active and target guards, including a record carrying `staging`); the record names no folder that is not in use; failure records only the reason code and never overwrites a newer active; an earlier folder of `history` chosen again has its old content renamed beside it as `<folder>.previous-<date>`; protected places include the config folder, active, pending and earlier folders | applying the copy while the server runs, or a pointer inside the folder itself: the key of the secrets and the plugins live there, a half-copied folder would lose them; a quiet start on an empty folder would create a new secrets key; and `HARNESS__HOME` has to win before anything reads it |

- Nothing else in this change is hard to reverse

## Criteria

### S0: The library takes the actions of a step (P1)

The wizard accepts the content of a consumer in its row of buttons.

**Acceptance Criteria**

1. WHEN a consumer projects an element with `wizardActions` THEN the wizard SHALL draw it between Back and Next, on every page, in paged mode
2. WHERE nothing is projected the wizard SHALL draw the same row as before, with the same two buttons and no other element
3. WHEN the library is synced THEN `node_modules/@decaf-ts/for-angular` SHALL still be a link to `angular-lib`, and the types there SHALL have `CRUD_WIZARD_PAGE_CHANGE_HANDLER`

### S1: The window and the plugins (P1)

Someone opens `/onboarding`, sees the window, turns plugins on and leaves.

**Acceptance Criteria**

4. WHEN the person opens `/onboarding` THEN the system SHALL show the window with the name and logo of the application, one bar for each step, the title and text of the step, and the language below the card, always dark and with no theme selector, with no side menu and no header (owner, 2026-12-27, 19:35)
5. The system SHALL draw one page for each panel of the slot `onboarding.step` whose plugin is on, by `order`, and no file of the onboarding in `plugins/core` SHALL have the id or the package of another plugin
6. The wizard SHALL be the one of the library, changed only by `theme`, `locale`, `handlers` and the region for actions
7. WHEN the person presses Next THEN the system SHALL call `complete()` of the step once, keep the page while it waits, with Back and Next disabled and the content not editable, and move only when it answers `true`
   - `false` or a rejection → the page and what was typed stay; two presses → one call
8. WHEN a page is shown after a move THEN the system SHALL put the focus on the content of the step, named by its title, and every step name SHALL be readable by a screen reader, with the present one marked as current
9. WHEN the person chooses a language below the card THEN the system SHALL change every text of the window without losing what was typed, and store it in `language` of the general settings
10. The window SHALL always draw in the dark palette, whatever the system or the stored theme, and SHALL draw no theme selector; leaving it SHALL give the theme of the person back (owner, 2026-12-27, 19:35)
11. The step Plugins SHALL match `design/pictures/10-plugins-1440-dark.png`: the plugins with information only that are on, and the optional ones with a switch, both in the order of their manifests
    - a plugin with no block in its manifest → not listed; an information one turned off by the operator → not listed
12. The manifests SHALL list as information Chat, Workspaces, Side panel, Agents, Files, Git, Skills, Commands, Providers, Usage, AI screens and Open in other app, and as optional Terminal, Browser, Memory, Voice, Remote control, Office, Image reading and Resume conversations, with only the first three ticked
13. IF a plugin downloads something, or needs a program that it does not bring, THEN its text SHALL say so
    - Browser, Voice and Remote control say that they may download; Office says that it needs LibreOffice; the other optional ones do neither
14. WHILE the window was never finished the switches SHALL start on when the plugin is on or its manifest says `selected`; WHERE the window was opened again after being finished they SHALL show only what is on
15. WHEN the person moves a switch THEN the system SHALL change only the choice, and call the server for nothing
16. WHEN the person presses Next on the plugins THEN the system SHALL turn on and off, one at a time, only the plugins whose choice differs from their state, showing the one in progress as in `design/pictures/11-plugins-busy-1440-dark.png`
17. IF the server refuses one THEN the system SHALL go on with the others, stay on the page and show the reason under that plugin as in `design/pictures/12-plugins-refused-1440-dark.png`
    - Next again → only what still differs is asked; the switch put back → the page moves
18. The system SHALL read an invalid or empty `onboarding` block of a manifest as absent, keep the plugin working, and write one warning with the name of the plugin
19. IF `onboarding` of the general settings is not empty, `done` or a valid id THEN `PUT /general-settings` SHALL answer `400` and store nothing
    - `"workspaces.onboarding"` → `200`; `"Step 2"` → `400`; `"../x"` → `400`
20. WHERE the window is 390 wide the system SHALL show one column, with no horizontal scroll with the fields and the buttons of normal size at the control height of a touch screen and every other target at least 24 by 24, as in `design/pictures/10-plugins-390-dark.png`
21. The system SHALL show every state in the dark palette, as in `design/pictures/10-plugins-1440-dark.png`: the dark pictures are the states and the light ones are no longer states (owner, 2026-12-27, 19:35)
22. The system SHALL show the English texts of `design/SPEC.md`, as in `design/pictures/10-plugins-en-1440-dark.png`
23. The route `GET /plugins` SHALL give the block `onboarding` of a plugin that is off

### S2: The default provider (P1)

Someone connects Claude Code or a provider with a key, and new conversations use it.

**Acceptance Criteria**

24. WHEN the step opens THEN the system SHALL ask for the state of Claude Code and show `design/pictures/01-provider-checking-1440-dark.png` until the answer, with the option of the key already usable
25. WHEN Claude Code is installed and signed in and no other option was chosen THEN the system SHALL choose it, read its models and show `design/pictures/02-provider-cli-ready-1440-dark.png` with its first model chosen
26. IF Claude Code is not installed THEN the system SHALL show `design/pictures/03-provider-cli-absent-1440-dark.png`, with the command to copy, and choose the option of the key
27. IF it is installed and not signed in THEN the system SHALL show `design/pictures/04-provider-cli-signed-out-1440-dark.png`, with the command given by the server; and WHEN the person presses "Check again" THEN the system SHALL ask again
    - the login waits to be renewed, the program does not answer, or it gives no model → the text of `design/SPEC.md` for it, "Check again", and the option cannot be chosen
28. WHEN the person presses Test or Next with a required field empty or an address that is not valid THEN the system SHALL call no server, mark each field with its text and put the focus on the first, as in `design/pictures/05-provider-key-empty-1440-dark.png`
29. WHEN the person presses Test THEN the system SHALL ask the provider for its models with the address, type and key of the form, store nothing, and show `design/pictures/06-provider-testing-1440-dark.png` and then `design/pictures/08-provider-connected-1440-dark.png`
    - one model → chosen; more → the person chooses; the provider has no list → a text field for the id of the model
30. IF the test fails THEN the system SHALL show the reason as in `design/pictures/07-provider-refused-1440-dark.png`, with one text for each: key refused (401, 403), no answer in time, address not reached, other status, empty list
31. WHEN the address, the type or the key changes after a test THEN the system SHALL forget the test and the model
32. WHEN the person presses Next with no passing test THEN the system SHALL run the test and stay on the page; with a passing test and no model it SHALL stay and mark the model
33. WHEN the person presses Next with a passing test and a model THEN the system SHALL send one message to the model with the values of the form before storing anything, and only when it answers store the provider turned off, turn it on, set it and the model as the default and go to the next step, showing `design/pictures/09-provider-saving-1440-dark.png` meanwhile
    - the model refuses → the page stays with the reason, nothing is stored, and the next attempt changes the same provider or creates it once and creates no second one
    - for a new provider the chosen model is stored first and turned on, the others turned off; for a provider that exists its records keep their names, limits and switches, the chosen one is turned on and newly listed ones are added off (the rule of Settings, one shared helper)
34. The key SHALL go only in the body of the test and of the save, and SHALL be in no address, log, stored row, storage of the browser or answer; after the save the form SHALL hold it no more
35. WHEN the person goes on with Claude Code THEN the system SHALL set it and the chosen model as the default; IF this window had turned Claude Code on and the person goes on with a key THEN the system SHALL turn it off
    - the same when the person leaves a reopened window by "Back to Settings" before going on
36. IF a provider of the person already exists THEN the step SHALL start from the present default, with its key never shown and a text that one is kept, and going on SHALL change that provider
    - a provider stored and turned off, left by a refused model and a reload → the step starts from it, and no second one is created
    - a slow list never overwrites a field the person typed; a failed list is told and no provider is created until the list answers

### S3: The first workspace (P1)

Someone chooses a folder and lands in the chat of it, or skips.

**Acceptance Criteria**

37. WHEN the person chooses a folder, by typing or by "Choose" (`design/pictures/15-workspace-choosing-1440-dark.png`), THEN the system SHALL fill the name with the last part of the path until the person types another, as in `design/pictures/14-workspace-filled-1440-dark.png`
    - Create and start with no folder → no call, the text of the empty field and the focus on it, over `design/pictures/13-workspace-empty-1440-dark.png`
38. WHEN the person presses "Create and start" THEN the system SHALL store the approval mode in `sessionPermission`, create the workspace, and open `/workspace/<id>` of it
    - a folder that already is a workspace → that one is opened, no second one
39. IF the server refuses the folder THEN the system SHALL stay, keep what was typed and show the reason under the field as in `design/pictures/16-workspace-refused-1440-dark.png`: 403 protected, 400 not found or not a folder, other the reason of the server
40. WHEN the person presses "Skip for now" THEN the system SHALL store no mode and no workspace, and open the workspace in use, or Home when there is none
41. The approval mode SHALL start at the stored one, or at `edits` when none is stored, with the names and texts that the chat uses, and the text of the chosen one below
42. The dialog of a new workspace SHALL draw the same folder browser component and keep its behaviour

### S4: The first start (P1)

The window opens by itself when it should, and only then.

**Acceptance Criteria**

43. WHEN Home is opened, `onboarding` is empty and `GET /ai/providers` gives no provider THEN the system SHALL open `/onboarding`
44. WHEN Home is opened, `onboarding` is empty and a provider is listed THEN the system SHALL open Home and store nothing
45. WHEN Home is opened and `onboarding` has the id of a step THEN the system SHALL open the window at that step, also with a provider listed; an id that no panel has opens the first step
46. WHEN Home is opened and `onboarding` is `done` THEN the system SHALL open Home, also with no provider, and ask for no provider
47. IF the settings or the providers cannot be read or take longer than the time limit, no plugin with a `required` step is on, or the progress cannot be stored (a device with limited access, also at a stored step) THEN the system SHALL open Home and never hold the person in the window; while the general settings have not answered the window shows a spinner in the card, and Home decides as soon as they answer, `done` first
48. WHILE it is the first run the system SHALL store the id of the first step before that step stores anything, and the id of each page when Next shows it
49. WHEN the last step is finished or skipped THEN the system SHALL store `done` and only then leave; IF it cannot be stored with any answer other than 403 THEN it SHALL stay and say so; a 403 never holds the person
50. WHEN the person presses "Open" in the row "First-run setup" of Settings, General THEN the system SHALL open the window at step 1 with "Back to Settings" below the card, as in `design/pictures/17-reopened-1440-dark.png`, and store no progress
51. WHERE the server is new, with an empty data folder, the whole path SHALL end in the chat of the new workspace with a default provider, and after a restart Home SHALL open
52. WHEN the application starts with no theme stored THEN the system SHALL be dark, also with the system in light, and the theme buttons SHALL show dark as chosen; the dark default SHALL hold while the system changes and the app runs; a stored `system` SHALL be stored explicitly, follow the system, and a stored `light` SHALL be light; `color-scheme` follows the theme in use on every page; the onboarding SHALL be dark in all three (owner, 2026-12-27, 19:35)
53. The brand (logo 56 and name 24 px, 600) SHALL sit inside the card, centred above the step bar, the same in the three steps, with no gradient and nothing of the brand outside the card; on a window lower than 880 px or narrower than a phone it SHALL take one line, logo 32 beside the name, for all three steps at once by the size of the window never by the step; the name sits 24 to 32 px above the step bar (owner, 2026-12-27, 20:20)

## Out of scope

| Excluded | Why |
| --- | --- |
| Codex by its program | it does not exist in the harness; the step lists the programs that `GET /cli` gives and knows, so it enters by its own driver |
| Installing Claude Code or signing in from the window | both run in a terminal of the person; the window gives the command |
| Reference tokens of credentials in the field of the key | the server refuses them for a provider not stored yet, and says so; Settings has them |
| Hooks, Webhook, Workflow, Board, Audit, Inbox, Rewind, Evals, Runners, Projects, Marketplace, Creator, the sandbox | the owner took out the first three; the others have no finished screen or nothing for a person to choose |
| Asking for the installation of LibreOffice, a voice model or a browser | each plugin already leads to it where it is used |
| Anything special for the desktop app | it opens the same page |
| The European Portuguese of older texts | `TICKET-27-12-2026-09`; the new texts are Brazilian |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| "Next only with a passing test": disabled or answering | Next stays enabled and answers: it runs the missing test or marks what is missing | a disabled button says nothing about why, and the library needs no other change | n |
| When the switches of the plugins act | on Next, one by one | three come ticked while their plugins are off: a switch that acts at once would mean two things on the same page | n |
| What the test proves | the list of models on Test, one short message to the chosen model on Next | some providers list their models to anybody, so a wrong key would pass the list alone; it is the test Settings already has, with one token | n |
| Where Skip leads with no workspace | Home, whose list has "Create workspace" | the chat needs a workspace; `/workspace` with none already leads there | n |
| Words of the fields | the ones of the approved pictures ("Endereço", "Tipo de API", "Chave"); the approval modes keep the names of the chat ("Aceitar edições") | the modes are the same options the person sees later in the composer | n |
| Other models of the provider | stored and turned off | what Settings does with a fetched list; the step says where they are | n |
| Leaving a reopened window | "Back to Settings" below the card | the first run has no way out, but someone who came from Settings needs one | n |
| Claude Code turned on when it is chosen | yes, its models can only be read while it is on | turned off again if the person goes on with a key | n |
| A plugin that asks for a restart | not treated | the loader asks for one only after a change of configuration or a failed reload, never for turning a plugin on | n |
| Existing installs whose providers are all removed | the window shows, since it was never finished there | it is what the owner said: no provider, and not finished before | y |

**Open questions:** none - all resolved or logged above.

### S5: The work folder and the global folder (owner, 2026-12-27, 19:50) (P1)

The work folder of the AI is real, and the global folder of the harness can be chosen and moves at the next start.

**Acceptance Criteria**

54. WHEN the step "Your first workspace" opens THEN the system SHALL show the field "Work folder" filled with the stored `WorkspaceSettings.workFolder` or `workdocs/ai`, editable, with its helper line and placeholder, as in `design/pictures/18-workspace-work-folder-1440-dark.png` (AC 54)
55. WHEN the person presses "Create and start" THEN the system SHALL store `workFolder` through `PUT /workspace-settings` (empty → `workdocs/ai`), then the approval mode, then create the workspace; IF `PUT /workspace-settings` answers `400` THEN the system SHALL stay, show the text under the field, focus it and create no workspace (AC 55)
56. IF `workFolder` of `PUT /workspace-settings` is not a relative path inside the workspace (absolute, drive prefix, `.`, `..`, empty segment) THEN the server SHALL answer `400` and store nothing; a valid relative path answers `200` (AC 56)
57. WHEN a turn of a conversation of a workspace builds its system prompt THEN the system SHALL include the absolute work folder `<workspace>/<workFolder>` and tell the model it is for documents, plans and specs, relative to the workspace root, created on first write (AC 57)
58. WHEN a skill exists at `<workspace>/<workFolder>/skills/<name>/SKILL.md` of the server workspace root (or of its nearest `.git` project root) THEN the skill catalog SHALL list it in the `project` layer (rank 100) and load it, with the same trust and scope as `.harness/skills`; no skill of another registered workspace enters the catalog and the person's own skills are not replaced by them; a setting change is picked up without a restart (AC 58)
59. The system SHALL NOT create `<workspace>/<workFolder>` when the workspace is created or the setting is saved; it SHALL exist after the AI first writes a file there with `fs_write` (AC 59)
60. WHEN the server starts THEN the system SHALL resolve the global folder as `HARNESS__HOME` (non-empty; created when missing, stopping only when it cannot be created or is not a folder) else the stored choice in the OS config folder else `~/.decaf-harness`, and every reader (secrets key, plugins, commands, skills, externals, instructions, CLI profiles, files extras, gen-ui engines, creator console, `harness config`) SHALL use it through the owner (`resolveHarnessHome()` or `ctx.harnessHome`); with `HARNESS__HOME` set, `GET /harness-home` SHALL answer `readOnly: true`; the default folder may be missing, a recorded non-default folder that is missing stops the start naming the folder and the two ways out (AC 60)
61. WHEN the person calls `PUT /harness-home` with `{ path }` THEN the system SHALL validate with the same function as the start: absolute path, new or empty folder or an earlier folder named by the record, never inside the config folder, a workspace, the server root or the persistence root, not inside or around the folder in use, the default or another earlier folder, protected places and allowed roots; and SHALL refuse with `400` and store nothing when one fails; a valid path SHALL answer `200` with `restartRequired: true`, store the choice and the roots it was checked against outside the folder, and leave the folder in use untouched until the restart; the pending folder SHALL be refused as a workspace and as a folder holding a workspace; a limited device answers `403` and a refused approval check answers `401` (AC 61)
62. WHEN the server starts with a stored choice different from the folder in use THEN, under one exclusive lock beside `home.json` whose owner is written atomically and whose dead-lock recovery runs under an exclusive `.claim` (so two starts over a dead lock never overlap), it SHALL wait a bounded time for a second start, re-read the record, not switch while another live server holds a lease on the folder being left, copy the content to a staging folder named in the record while keeping modes, verify type, mode, size and stream SHA-256 of every file and link target (links into the source rewritten to the target; sockets and FIFOs skipped with one warning), record the ready folder before the switch, then rename into place and only then use it; the old folder SHALL remain with the same content; an earlier folder chosen again SHALL have its old content renamed beside it as `<folder>.previous-<date>`, never deleted (AC 62)
63. IF the copy fails or is interrupted before the rename THEN the server SHALL keep using the old folder, record the reason code (never a message; never overwriting a newer active), answer `error` and `errorPath` on `GET /harness-home`, leave the new folder empty or absent, and never delete content of the old folder; the next start SHALL remove only the staging path the record names after checking it is that staging folder; IF `home.json` is cut, empty, unreadable or of a newer version, or a recorded non-default folder is missing THEN the start SHALL stop with a clear message naming the file or folder and the two ways out (mount/restore, or `HARNESS__HOME`), create no empty folder or key and never overwrite the record; only the default may be missing (AC 63)
64. WHEN `GET /harness-home` is called THEN the system SHALL answer `{ home, source, readOnly, pending, restartRequired, error, errorPath, setsAsideEarlier, defaultHome }`, with `home` from the folder in use, never computed from the file alone; `PUT /harness-home` SHALL ask the same approval check as widening the approval mode (configured credential, PIN when on, this computer as it is when neither); a limited device answers `403`; a device with full access answers as the person at the computer (AC 64)
65. The step "Your first workspace" SHALL draw the "Global folder" row closed by default with its path and "Alterar", and its open, refused, read-only and waiting-for-restart states, dark only because the onboarding is always dark, as in `design/pictures/18-workspace-work-folder-1440-dark.png`, `design/pictures/19-global-folder-open-1440-dark.png`, `design/pictures/20-global-folder-refused-1440-dark.png`, `design/pictures/21-global-folder-readonly-1440-dark.png` and `design/pictures/22-global-folder-restart-1440-dark.png`; the row SHALL show loading with no "Alterar" and "Try again" after a read failure, never send an empty path, say that a typed folder was not saved before leaving it, return focus to "Alterar" after Save or Cancel, show the reason text from the server code, and show the one line saying an earlier folder keeps its old content beside it as `<folder>.previous-<date>` (AC 65)
66. WHEN Settings, General is opened THEN the system SHALL draw the same "Global folder" row in the light and dark palettes, closed, open and read-only, as in `design/pictures/23-settings-global-folder-closed-1440-light.png`, `design/pictures/23-settings-global-folder-closed-1440-dark.png`, `design/pictures/24-settings-global-folder-open-1440-light.png`, `design/pictures/24-settings-global-folder-open-1440-dark.png`, `design/pictures/25-settings-global-folder-readonly-1440-light.png` and `design/pictures/25-settings-global-folder-readonly-1440-dark.png` (AC 66)
67. WHEN a start finished copying to the chosen folder THEN the desktop app SHALL offer to restart it, and the shell SHALL follow the same owner for its door 2 `home` folder; WHEN the server stops at start because the record or a recorded folder is unusable, the opening window SHALL show the stop message naming the file or folder and the two ways out; `desktop/**` is not changed by this slice and the lines the shell needs are written in `workdocs/ai/reports/onboarding-lines-folders.md` (AC 67)

68. WHEN the server starts with a steady-state record (current version, `active = home`, no pending choice, staging or error) THEN it SHALL take no lock and start with a read-only config folder; a lock file SHALL carry its owner atomically, recovery of a dead lock SHALL run under an atomic `.claim`, two starts over a dead lock SHALL never overlap, and an empty or unreadable lock SHALL be claimed as dead after a short grace (AC 68)
69. WHEN `HARNESS__HOME` names a folder that does not exist THEN the start SHALL create it; it SHALL stop only when the folder cannot be created or is not a folder; the stop for a missing folder is only for a folder the record names (AC 69)
70. Every path that ends in using a folder, including a record carrying `staging`, SHALL pass one guard function (history/default/current active and the target guards) before renaming or using it; a live lease SHALL block the switch only when it uses the folder being left; `harness config` SHALL print the folder in use read from the record without copying or writing; browser folders SHALL never default to the current folder; no second copy helper bypassing the lock and record SHALL be exported (AC 70)

**Assumptions (S5)**

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Light drawings of the new onboarding states | not drawn: the onboarding is always dark | the owner's later decision of 19:35 (AC 10, AC 52) makes the light states no longer states; Settings > General is drawn light and dark | y - owner, 2026-12-27, 19:35 |
| Where the choice is kept | the OS config folder (`decaf-harness/home.json`), outside the folder itself | the order says "outside the folder itself, by the conventions of the system"; `XDG_CONFIG_HOME`/`APPDATA`/`Library/Application Support` are those conventions | n |
| Failing copy keeps trying | the next start tries the copy again while the choice stays stored; the error stays visible until a copy succeeds or the choice changes | the old folder keeps working, and a fixed permissions problem does not need the choice typed again | n |
| The open edit of the global folder | a full path text field; no folder browser | the browser component belongs to the workspaces plugin and a row shared with Settings cannot depend on it | n |
| Going back to an earlier folder | allowed for an earlier folder named by the record; its old content is renamed beside it as `<folder>.previous-<date>` and never deleted; any other non-empty folder stays refused | decided by the orchestrator in fix 2, the owner will be told | y - orchestrator, 2026-12-27 |



## Differences from the source

None - the product matches the source

## Sources

- request of the owner, 2026-12-27 - binding - the three steps, their order and rules, when it shows, the wizard of the library, the contract between core and plugins
- `design/onboarding.html`, `design/pictures/` and `design/SPEC.md` - binding - every state, measure and text. Drawn from the approved layout (`design/mock/`) with the fonts, logo, icons, colours and components of the application, which the owner said were provisional there; section 9 of `design/SPEC.md` lists what changed from it
- `TICKET-22-12-2026-57` - reference - the order save, default, continue; the separate reason when only the last part fails; the cases of the earlier page
- the README of `DcfCrudWizardComponent` - reference - page event and page gate
- order of the owner, 2026-12-27, 19:50 (`workdocs/ai/reports/onboarding-folders-order.md`) - binding - the work folder field and the effect of `WorkspaceSettings.workFolder`; the global folder of the harness, its owner at start, the copy at the next start and the row in the onboarding and in Settings
