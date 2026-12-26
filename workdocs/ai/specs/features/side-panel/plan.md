# The side panel becomes a plugin, step B: the switch

**Approved**: 2026-12-26 - user: "Tu tem que se virar sozinho agora aí."

The words above were said while the queue of work was handed over; the owner said nothing about this plan itself. What he decided is in `workdocs/ai/project/instructions.md`, "Right panel": a plugin of its own, locked, with settings of its own.
Step A, the copy nobody uses, is approved at `f960a31c` (`REPORT.md`, `REVIEW.md`). This plan replaces the one of step A, which is in the history of this file.

## Problem

The panel at the right of the Workspace exists twice: `src/ui/harness/right-panel`, which runs, and `plugins/side-panel`, a tested copy. Every correction has to be made in both (`0b720e23`), the one that runs reads the Workspace by itself, so no other page can show it,
and it keeps a menu written by hand. Three weak points of the copy, found in its review, would reach the first page without a workspace.

After this there is one panel, in the plugin, always on. The Workspace works as before, any page can show the panel by registering itself, and a person chooses three things about it in Settings. Who changes nothing sees one difference: the menu of a tab is the shared one, a little wider.

## Shape

It reuses the copy, its tests, `HarnessPlugin` and the settings of `plugins/dummy`; nothing of the panel is written again. The rules (whose tab it is, how many closed tabs, when it opens and closes) run in `DcfHarnessSidePanelStateService`, which the front-end specs reach without a screen;
the check of what is saved runs in `SidePanelSettingsService`, reached by Vitest with the RAM adapter.

1. `WorkspacesPlugin` (exists) -> `registry.ts` (exists) - registers the Workspace as the page underneath, for the whole life of the plugin
2. `DcfHarnessSidePanelStateService` (exists) - reads the page on screen; keeps tabs, panes, closed tabs and open state of each session
3. the plugins files, git, terminal and browser -> `registry.ts` (exists) - entries, requests and guests, with the same functions
4. `RootShellComponent` (exists) - reads the state service: open, width, expanded, detached
5. `DcfHarnessSidePanelTabsComponent` (exists) - draws strips, launcher, panes and menu; `WorkspacePageModel` (exists) mounts it
6. `SidePanelPlugin` (exists) -> `SidePanelSettingsController` (door 3) - reads and saves the settings, and hands them to the state service
7. `SidePanelSettingsService` (new) - checks them, persists `SidePanelSettings` (door 3)

```mermaid
flowchart LR
    W[WorkspacesPlugin] -- 1 --> R[registry.ts]
    R -- 2 --> S[DcfHarnessSidePanelStateService]
    E((files, git, terminal, browser)) -- 3 --> R
    S -- 4 --> H[RootShellComponent]
    S -- 5 --> T[DcfHarnessSidePanelTabsComponent]
    M[WorkspacePageModel] -- 5 --> T
    P[SidePanelPlugin] -- 6 --> C[SidePanelSettingsController]
    C -- 7 --> V[SidePanelSettingsService]
    P -- 6 --> S
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | the panel follows the page registered, not the Workspace. The Workspace is always registered, so today they are the same |
| stored data | one new row; nothing to migrate, as the tabs live in the memory of the page. No row gives the defaults, which are today's behaviour |
| readers | the 20 files that import the registry, the state or the component change the import, and nothing else |

```mermaid
erDiagram
    SidePanelSettings
```

New: `SidePanelSettings`, one row, no relation.

### The three points of the review

| Point | Decision | Why it is right for a panel of many pages |
| --- | --- | --- |
| 1. a tab opened while the folder is unknown, in a page with no workspace, may never learn it | keep the last clause of `fillPath` and make the effect also read the key: the tab learns its folder when its session is on screen | the reviewer proved that no test needs the clause. But without it, a page whose sessions have different folders gives the folder of one session to the hidden tab of another, and a terminal would open in the wrong project. The two cost one line |
| 2. a guest of a session that is not on screen takes the page on screen as its own | a guest whose session is not on screen and has no tab yet waits: it enters when its session comes on screen. The effect already runs again then | the panel cannot know whose session it is, and guessing is the error. The old panel had it between workspaces; it leaves too |
| 3. `mapClosed` compares only the workspace | the closed tab keeps its page, and one method of the state service answers "is this tab of the page on screen?" for open and closed tabs | two rules for one question is how it went wrong |

### The settings

| Field | Text in pt / en | Values | Default | What it does |
| --- | --- | --- | --- | --- |
| `closedTabs` | "Abas fechadas lembradas" / "Closed tabs remembered" | whole number, 0 to 50 | 8, as today | how many "New tab" offers again. A smaller number holds at once, for what is already remembered too |
| `openInNewConversation` | "Abrir em conversa nova" / "Open in a new conversation" | on, off | off, as today | an empty conversation nobody touched starts with the panel open on "New tab", and stays open with its first message. Never the drawer of a narrow window |
| `closeWithLastTab` | "Fechar com a última aba" / "Close with the last tab" | on, off | on, as today | off: the panel stays open and shows "New tab" |

The section is "Painel lateral" in pt and "Side panel" in en. A locked plugin shows no switch. A change holds at once in the tab of the browser that made it, and in the others when they load again.

### The files, by a search of 2026-12-26 at `d026eb15`

The search is in the prompt of the implementer and is run again before the switch: other work is changing some of these files. About 56 files of the product, 24 tests and 20 documents.

| Group | Files |
| --- | --- |
| the plugin | `package.json`, `src/index.ts`, `src/backend/{index,bundle}.ts`, `src/ui/{plugin,shell,registry,public-api}.ts`, `src/ui/services/state.service.ts`, `src/ui/components/tabs/tabs.component.ts`; new: `src/shared/{index.ts,constants/tables.ts,models/SidePanelSettings.ts}`, `src/backend/settings.{service,controller}.ts`, `src/ui/i18n/{en,pt}.json` |
| moved, inside `src/ui/harness/` | `lazy-component.*` and `plugin-activity.*` to `plugins/`; `leave-workspace.guard.*` to `workspaces/` |
| deleted | the other 15 files of `src/ui/harness/right-panel/` |
| other import, `src/ui/harness/` | `public-api.ts`; in `workspaces/`: `workspace.service.ts`, `harness-workspaces-page/*.component.ts`, `harness-workspace-sessions-list/*.component.ts`, `composer-mic.registry.ts`, `workspace-branch.registry.ts`, `workspace-worktree.registry.ts`, `bottom/bottom.{registry,component}.ts` |
| other import, plugins | `browser/src/ui/panels.ts`; `files/src/ui/panels.ts`, `files/src/ui/services/{chat.service,tabs}.ts`; `git/src/ui/helpers/host.service.ts`; `terminal/src/ui/panel/{terminal-panel.service,terminal-tabs}.ts`; `workspaces/src/ui/{plugin,slots}.ts`; `package.json` of these five |
| the application | `src/frontend/src/app/`: `app.config.ts`, `components/shell/root-shell.component.ts`, `pages/workspace/WorkspacePageModel.ts`, `plugins/panel-stubs.registration.ts`, comment of `components/shell-menu-actions/menu-actions.registry.ts`; `src/frontend/src/{global.scss,tailwind.css,test-setup.ts}`; `plugins/inspector-panel.registration.ts` only if the session info has not deleted it |
| turning it on | `src/backend/core/config.ts`; root `package.json`, `package-lock.json`; `src/frontend/{tsconfig,tsconfig.spec}.json`, `src/frontend/src/app/plugins/{tsconfig.browser-app.json,plugins.generated.ts}`; **`vitest.config.ts`** (the old plan missed it: there is no link in `node_modules`, and the Node tests that reach `@harness/ui` would not find the registry) |
| front-end specs | `root-shell.component`, `root-shell.panel-state`, `plugin-panels`, `workspace.service`, the two components of `workspaces/`, `bottom.component`, `core/.../provide`, `plugin.spec.ts` of browser, dummy, files, git, terminal and workspaces, `files/.../chat.service`, `terminal-panel.service` |
| Node tests | `plugin-list`, `boot-config`, `settings-manifests`, `settings-number-required`, **`plugins/browser/structure`** (its list of allowed imports); new: `plugins/side-panel/tests/unit/bundle.test.ts`, `tests/integration/server/side-panel-plugin.test.ts` |
| documents | root `AGENTS.md`, `README.md`, `PARITY.md`, `DESIGN.md`; `src/ui/harness/README.md`; `src/backend/plugins/AGENTS.md`; the plugins side-panel, files, terminal, workspaces, chat; `workdocs/{4-Description,5-HowToUse,architecture,plugin-catalog,plugin-development}.md`; `instructions.md`; skills `harness-plugin` and `harness-ui-components`; `STATE.md`; the ticket |

What stays as it is: the test ids `harness-right-panel-*`, the texts `harness.workspace.rightPanel.*` (also of the terminal, files, browser and the bottom part) and the `RightPanel` names of the registry. The cards Sites and Side conversation stay, with the empty state of the library in place of the stub.

**Who may import what.** `src/ui` takes from the plugin only `@decaf-ts/harness-side-panel/ui/registry`, which has nothing of `@harness/ui` at run time, so no circle closes. Plugins and the application take `/ui/shell`; the page model takes `/ui`.
`lazy-component` and `plugin-activity` stay in `@harness/ui`, with the same names: they are general, and the core, git, providers and usage plugins use them.

### Order against the other work

| Work | Order | What the second adapts |
| --- | --- | --- |
| session info (`TICKET-26-12-2026-05`), already being built | **first**, at least its slice S4 (icon, box, card out of the panel). Slices 1 and 2 of this plan touch only `plugins/side-panel` and the lock file, and may go beside it | this one: `inspector-panel.registration.ts` is gone; `WorkspacePageModel`, the shell, `plugin.ts` and `slots.ts` of the workspaces plugin have the new region and slots, which stay; new files may import the registry, and the search finds them |
| connections, step 1 (Git), committed | done | nothing: `host.service.ts` changes one import |
| texts, settings menu, side menu | they are in `src/frontend/src/app/components` and the catalogues | nothing in common but `root-shell.component.ts`: the switch waits for a clean file |
| `TICKET-26-12-2026-01`, the rename of `open-with` | apart | the ticket stays open for it |

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /side-panel/settings` | nothing | `{ id, closedTabs, openInNewConversation, closeWithLastTab }` | `200`, `401` | who may call the server, as the settings of every plugin; the rest `401` |
| `PUT /side-panel/settings` | any of the three fields | the same, after the save | `200`, `400`, `401` | same. `400` for an unknown field or a value out of the table, and nothing is saved |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. how a page gives its context (`AD-099`, exists), with one line more in the contract: `workspacePath()` is `undefined` until the folder **of the session on screen** is known | `registerRightPanelPage(page: RightPanelPage): () => void`; a page that leaves and comes back registers the same object | one folder for a page - a page of projects has one for each session |
| 2. the light entry of the registry | `@decaf-ts/harness-side-panel/ui/registry` | `/ui/shell` for `src/ui` too - it imports `@harness/ui`, which closes a circle |
| 3. what is stored, and its routes | table `harness_side_panel_settings`, one row `id: "side-panel"`; model `SidePanelSettings` with `closedTabs: number`, `openInNewConversation: boolean`, `closeWithLastTab: boolean`; section `side-panel.settings`, order 55 | fields of `WorkspaceSettings` - other pages will show the panel; the browser storage - the choice would not follow the person |
| 4. always on | `@decaf-ts/harness-side-panel` in `DEFAULT_ENABLED_PLUGINS` and in `LOCKED_PLUGINS` | default only - turned off, the shell and four plugins would call a panel that is not there |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a tab belongs to its page (P1)

The three points of the review, in the plugin, before anybody uses it.

**Acceptance Criteria**

1. WHEN a tab was opened in a page with no workspace while its folder was unknown THEN it SHALL get the folder of its own session when that session is on screen, and SHALL keep it when hidden; it SHALL never get the folder of another session or page
   - opened in `p1` with no folder; `p2` on screen gives `/b` → still none; `p1` on screen gives `/a` → `/a`; back to `p2` → `/a`
2. WHEN a guest arrives for a session that is not on screen and has no tab THEN the panel SHALL add it when that session comes on screen, with the workspace and the folder of then
   - guest of `s2` (workspace `w2`, `/two`) while `s1` (`w1`, `/one`) is on screen → no tab; `s2` on screen → one tab, `/two`
3. WHEN a page with no workspace renames or drops tabs THEN the recently closed tabs of another page SHALL stay, and those of its own sessions SHALL follow

### S2: the panel has settings (P1)

**Acceptance Criteria**

4. WHILE nobody saved a setting the panel SHALL do what it does today: 8 closed tabs, closed in a new conversation, closed with its last tab
5. WHEN a person sets the number of closed tabs THEN "New tab" SHALL offer at most that many, at once, also of those already closed; `0` offers none
6. WHERE "open in a new conversation" is on, WHEN an empty conversation of a workspace comes on screen THEN the panel SHALL open on one "New tab" and SHALL stay open when the first message is sent
   - closed by the person → stays closed; settings that arrive after the conversation → opens then; a conversation that already exists → as it was; a narrow window → the drawer stays closed
7. WHERE "close with the last tab" is off, WHEN the last tab of the session on screen closes THEN the panel SHALL stay open with one "New tab"
   - also when only the server had opened it; a panel the person had closed stays closed when a file of a hidden session is deleted
8. IF a value is out of the table or a field is unknown THEN the system SHALL answer `400` with the name of the field, and SHALL save nothing
9. WHEN the server starts again THEN the saved values SHALL be there; IF the read fails THEN the panel SHALL use the defaults and ask again with the next conversation
10. The section SHALL be "Painel lateral" in pt and "Side panel" in en, with no switch, and every text SHALL exist in both

### S3: one panel (P1)

**Acceptance Criteria**

11. The folder `src/ui/harness/right-panel` SHALL not exist, and nothing SHALL name it, its component or its state class
12. The plugin SHALL be on in every start, and turning it off or removing it SHALL answer `409`
13. The folder `src/ui` SHALL take only the registry of the plugin, and the panel SHALL stay out of the first load
14. The Workspace SHALL be the page underneath, and SHALL be built only when somebody asks for it, as today
15. The panel SHALL keep every behaviour of the table below

**How each behaviour is proven after the switch**

| Behaviour | Proof |
| --- | --- |
| tabs: open, activate, order, one per instance, state kept | `tabs.component.spec.ts` (`[C85]`, `[C35]`, `lists file tabs before panel tabs`, `gives a tab back its saved state`), 46 titles of the copy |
| split and resize | `[C87] opens to the side and below in their own panes`; `[C86]` of the tree |
| drag to split | only the tree and the end of a drag were tested: a new test drops a tab on the right half and finds two panes |
| closed tabs, reopen | `closes the panel with its last tab and offers the closed one again`, and AC 5 |
| unsaved question: close, Close all, change of workspace, leaving the page | `asks before closing an unsaved tab`, `asks every tab of Close all`, `asks every mounted tab before the workspace is left`; `leaveWorkspaceGuard`, moved with its spec |
| draft to session, one panel per session, archive | `state.service.spec.ts`; `[C35]`; `runs closed only on a close of the person and on archive` |
| detached window, docked edges, width, expanded, drawer | they are of the shell: `right.component.spec.ts` (`floats`, `resizes the floating window`), `root-shell.component.spec.ts`, `root-shell.panel-state.spec.ts`. The specs of the shell change only imports and names |
| bottom region | `bottom.component.spec.ts`; `toggles the footer from the top region` |
| shortcuts | `[C41]`, five titles, and `C41 Mod+P opens the files entry shows the region` with the real shell |
| requests of other plugins | `[C36]` of the shell, `chat.service.spec.ts` of files, `plugin.spec.ts` of git |
| plugins on and off, lazy loading | `provide.spec.ts`, `plugin.spec.ts` of each plugin, `[C20]`, `lazy-component.spec.ts`, `plugin-activity.spec.ts` |
| terminals of the agent, pinned, after a reload | `terminal-panel.service.spec.ts` with the new panel |

## Out of scope

| Excluded | Why |
| --- | --- |
| a second page in the product | none was asked. Before one exists, what is inside the tabs has to follow the page too: files, git and terminal still read the Workspace, and the guests of a draft would land on the page on screen |
| the rename of `open-with` | planned apart; the ticket stays open for it |
| moving the texts and the test ids | they are also of other plugins, and the test ids are the pin |
| settings that change in every open browser tab at once | the updates entry could carry it; three choices made rarely do not ask for it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| the three settings and their defaults | the table above | the owner has not chosen; the defaults are what the panel does today | n |
| order of the section | 55, just before Terminal | the tools of the panel come after it | n |
| `closeWithLastTab` off shows "New tab" | yes | an empty panel the person opens already shows it | n |
| the empty state of the two cards | at the top of the tab, not in the middle | the library has no slot for it, and a component for two cards that wait for a plugin is too much | n |

**Open questions:** none blocks.

- `open` - which settings the owner wants, once he has seen the three

## Differences from the source

None - no source draws a screen

## Skills

Read in this order by the implementer and the reviewer; they are in `workdocs/ai/skills/`.

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/decorators.md` and `persistence.md` | manifest, model, routes, the class of the plugin |
| `harness-settings`, with `references/model.md` and `saving.md` | the settings section |
| `harness-ui-components` | names, folders, what each side may import |
| `decaf-angular`, `decaf-angular-component`, `decaf-angular-testing` | the component and its specs |
| `decaf-code-smells` (reviewer) | review of the template |
| global `spec-lean` (`references/build.md`), `vitest`, `typescript` | building by slices, tests |

## Sources

- request of the owner, 2026-12-26, in `workdocs/ai/project/instructions.md`, "Right panel" - binding - a plugin, locked, with settings, serving other pages
- `workdocs/ai/artifacts/TICKET-26-12-2026-01-move-the-right-panel-and-open-with-to-th.md` - binding - what the panel is and who owns it
- `REVIEW.md`, "Re-review 2" - binding - the three points
