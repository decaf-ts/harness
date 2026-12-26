# What is left of `src/ui` goes to the plugins

**Approved**: 2026-12-26 - user: "Sem regredir nada" (team mode: plan review waived; verification is the team reviewer's). The owner put this move last in the queue (`TICKET-26-12-2026-02`) and is away until the queue ends.

## Problem

A capability is still cut in two: `plugins/<id>` has the server, the models and the registration, and about 57,000 lines of screens and services are in `src/ui`, which no plugin owns. The Workspace alone is 16,000 of them, while `plugins/workspaces` has its settings and the
binding of the chat. Whoever changes a capability edits two places, and `src/ui` takes names from plugins that take names from `src/ui`.

When this ships, each screen is in the plugin of its capability, what many plugins use is in the core plugin, and `src/ui` has only the stories, the test support and the frozen `agent`. A person who uses the application sees no difference.

## Shape

Nothing is written twice: files are moved by `git mv`, imports are rewritten by a script, and only the side menu is split by hand. No rule that changes an outcome moves to another layer; the ones in pure files (`harness-session-list.model.ts`, the page state) stay pure and keep their tests.

1. `evidence/move-table.mjs` (exists) - says where each file goes and by which entry others take it
2. `evidence/move-ui.mjs` (exists) - moves one part, rewrites every import by the file that declares the name, fills the entries, and records the old folder of each new one
3. `evidence/wire-entry.mjs` (exists) - paths of the three tsconfigs, aliases of Vitest, Tailwind, manifests, lock and the light class of a plugin with its first screen
4. `@decaf-ts/harness-core/ui/common` (door 1) - what every plugin takes from the core beside the settings
5. `HARNESS_WORKSPACE_PAGE` (door 2) - what files, git and terminal ask the open page; the application binds it to `WorkspaceService` (exists)
6. `@decaf-ts/harness-workspaces/ui/menu` (door 3) - the actions of the side menu, light enough for the first load
7. `src/ui/undrawn` of three plugins (door 4) - what no route, slot or template draws
8. out: `evidence/compare-ui.mjs` (exists) and `evidence/first-load.mjs` (exists) say that nothing a person, a spec or a style sees changed, and what the first load holds

```mermaid
flowchart LR
    T["evidence/move-table.mjs"] -- 1 --> M["evidence/move-ui.mjs"]
    M -- 2 --> W["evidence/wire-entry.mjs"]
    W -- 3 --> C["@decaf-ts/harness-core/ui/common"]
    W -- 3 --> N["@decaf-ts/harness-workspaces/ui/menu"]
    W -- 3 --> U["src/ui/undrawn"]
    P["HARNESS_WORKSPACE_PAGE"] -- 5 --> S["WorkspaceService"]
    C -- 4 --> P
    N -- 6 --> V["evidence/compare-ui.mjs"]
    U -- 7 --> V
    S -- 8 --> V
    V -- 8 --> F["evidence/first-load.mjs"]
```

**Parts.** Each leaves the application working and is reviewed before the next. Counts come from a run in a copy at `e176f22b` (`evidence/TRIAL.md`).

| Part | What | Moved | Others changed | Prompt | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | the test support to `src/ui/testing`; the side menu to `plugins/workspaces`, each section a component | 28 | 95 | `IMPLEMENTER-PROMPT-1.md` | 6 |
| 2 | the contract of the page; the rest of the Workspace | 67 | 76 | `IMPLEMENTER-PROMPT-2.md` | 5 |
| 3 | what many plugins use, to the core; styles and icons | 187 | 349 | `IMPLEMENTER-PROMPT-3.md` | 6 |
| 4 | each other screen to its plugin; the aliases, rules and documents of the old place go | 244 | 80 and documents | `IMPLEMENTER-PROMPT-4.md` | 5 |

**The scripts and the hand are apart.** The first commit of a part (the first two of part 1, after its pin) is what the scripts write, and nothing else: the reviewer runs them again on its parent and compares the two trees, so nobody reads hundreds of renamed files. The next ones have the edits by hand, and only they are read line by line. Between the two the application builds and works; the structure
tests named in the prompt are red until the next commit, which follows at once.

**The side menu after part 1**, all in `plugins/workspaces/src/ui`:

| Component | Shows | From |
| --- | --- | --- |
| `components/actions` | Home, Search, Refresh, New session, and the overflow | `app-shell-menu-actions` |
| `components/sidebar` | the host: gives the sections the page, and registers three of the actions | `app-workspace-sidebar-host` and `harness-workspace-sidebar`, one inside the other today |
| `components/folder` | the folder selector, or its name when there is one only | the header of the list |
| `components/filter` | the button and menu of archived rows, the search box | the same |
| `components/pinned`, `components/conversations` | the two sections, folded or not | the body of the list |
| `components/row` | one conversation: state, fork mark, title, time, menu; also a search result | templates `sessionRow`, `statusSlot`, `forkMark` |
| `components/archive-dialog` | the question of stop and archive | the end of the list |
| `components/list` | puts the sections together, in one workspace or in all | what is left of `harness-workspace-sessions-list` |
| `services/session-list.store.ts` | load, notices, pins, archive, query: one instance for each list | the class of the list, 1,254 lines |

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `WorkspaceService` was a name every plugin knew; now only `plugins/workspaces` and the application do |
| stored data | nothing to migrate: no storage key, table or route changes |
| readers | who imports `@harness/ui` and `@harness/files`: all rewritten; the two names end in part 4 |

Data: none - no model, table or stored key is touched

## Surface

None - nothing consumed outside. No route changes, and `src/ui` was never published.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the shared entry of the core | `@decaf-ts/harness-core/ui/common`: `HARNESS_UI_API_BASE`, `HARNESS_UI_API_TOKEN`, `HarnessUiApi` and its views, `HarnessPreferencesService`, modal, theme, resize handle, lazy components, `isPluginActive`, the contracts of the page and of the composer | put them in `/ui`: the application would read the settings components at start; one entry for each: 14 new lines in each of 6 configurations |
| 2. what a plugin asks the open page | `HARNESS_WORKSPACE_PAGE: InjectionToken<HarnessWorkspacePage>`, 12 members, in `ui/common`; bound with `useExisting: WorkspaceService` in `app.config.ts` | let files, git and terminal import `@decaf-ts/harness-workspaces`: workspaces already takes files, so a circle, and the ticket refuses it; put the 3,300 lines of the service in the core: the core would own the Workspace |
| 3. the actions of the side menu | `@decaf-ts/harness-workspaces/ui/menu`: `DcfHarnessWorkspacesActionsComponent`, `registerMenuAction` | export them from `/ui`: the shell reads them at start and would bring the page of the Workspace with them |
| 4. what nobody draws | `plugins/{core,files,workspaces}/src/ui/undrawn/`, with `package.json` `{ "private": true, "sideEffects": false }` | `components/`, as the rest: 204 kB more in the first load, measured; delete them: the word of the owner |
| 5. the test support | alias `@harness/testing/*` to `src/ui/testing/*`, beside `@harness/stories/*` | an entry of the core: two of its stubs are components the structure rules refuse, and it would be published |

- Nothing else in this change is hard to reverse

## Criteria

### S1: nothing changes for a person (P1)

It holds for every part, and each part ends when it is proven for that part.

**Acceptance Criteria**

1. WHEN a part is finished THEN the system SHALL have the same test ids, texts, roles and names, element tags, classes, storage keys and routes, each the same number of times, as before the part
   - a test id used twice before and once after -> refused; one template written in two sections of the side menu -> named in the report with the reason
2. WHEN a part is finished THEN every spec that existed SHALL exist with its title, pass, and have no expectation loosened
3. WHEN a part is finished THEN the first load SHALL hold at most 5 kB of JavaScript more than before the part, and no file of a lazy screen
4. The system SHALL keep each class name, file name and selector that the structure rules accept; a rename that no rule asks for SHALL not be in the change

### S2: the side menu belongs to the Workspace plugin (P1)

**Acceptance Criteria**

5. The system SHALL draw the side menu of the Workspace with the components of the table above, each with its template, theme, spec and README, and `src/frontend` SHALL hold none of them
6. WHILE the side menu is open, in icons or in a list, in one workspace or in all, collapsed or not, the system SHALL do what it does today: search, refresh, new conversation, change of folder, archived rows, fold of a section, five rows and the rest, archive with its question, restore, live state, a title that arrives
7. WHEN Settings is open THEN its menu SHALL show the same actions

### S3: the rest of the Workspace (P1)

**Acceptance Criteria**

8. The system SHALL have the page, top bar, bottom part, dialogs, service and registries of the Workspace in `plugins/workspaces`, and no other plugin SHALL name `WorkspaceService`
9. WHERE a plugin asks the open page the system SHALL answer by `HARNESS_WORKSPACE_PAGE`, with the same values and at the same moment as the service

### S4: what many plugins use is in the core (P1)

**Acceptance Criteria**

10. The system SHALL have in `plugins/core` what two or more plugins, or a plugin and the application, take from `src/ui`, and the core SHALL import no plugin beyond what it does today
11. The build SHALL serve the same icons at `/assets/harness/icons/` and the same compiled styles

### S5: each screen in its plugin, and the old place ends (P1)

**Acceptance Criteria**

12. The system SHALL have only `agent`, `stories` and `testing` in `src/ui`, and a structure test SHALL fail when another folder appears
13. The system SHALL have no `@harness/ui` nor `@harness/files`, in code, configuration, rules or documents that describe the present
14. A structure test SHALL hold the list of links between plugins that exist today, fail on a new one, and fail when a link of the list is gone and still listed
15. The module map, the rules, the skills and the documents SHALL describe the new places
16. The system SHALL keep `src/ui/agent` as it is but for its import lines, and `UNUSED.md` SHALL stay true

## Order, and what runs beside what

| Turn | Work | Beside it |
| --- | --- | --- |
| 1 | `connections` step 4 | nothing: it changes `src/ui/harness/public-api.ts`, `api` and `testing` |
| 2 | part 1 | `connections` step 5: no file in common |
| 3 | `connections` step 6 | the review and the fixes of part 1 |
| 4 | part 2 | the server half of `conversation-menu` |
| 5 | the screen half of `conversation-menu` | nothing |
| 6 | part 3 | nothing: it rewrites imports in 23 plugins |
| 7 | part 4 | nothing |
| 8 | `split-view` slices 3 to 6, which need parts 1 to 3; `agents-plugin`, which needs all | each other's files are apart but for documents |

Two things in the same tree never run two test suites at once.

## Out of scope

| Excluded | Why |
| --- | --- |
| delete what nobody draws, `src/ui/agent` included | taking a screen away is the word of the owner; the list is `evidence/MAP.md` |
| short names for the files, folders and classes that move | no rule asks for it, and it would hide a real change among renames; the gradual rename has its ticket |
| the texts of the moved screens, from the catalogue of the application to the ones of the plugins | the texts work where they are; a key moved by mistake is a text lost |
| `ng-packagr` for the `ui` entries | `TICKET-22-12-2026-01` |
| split `HarnessUiApi` by plugin | it changes how each screen calls the server; not a move |
| one conversation row beside another, groups | their own tickets |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| screens drawn by nobody move too | yes | the ticket lists them by name | n |
| the board, evals, projects, runners, studio and recovery plugins get a class in the browser | yes, with an id and nothing else | the structure rules ask for it when a plugin has `src/ui`; it costs 1 kB in all | n |
| the bindings of integrations and the graph of tasks | `plugins/projects` | no plugin owns them, and their data is of a project | n |
| three undrawn parts of the conversation | the core, not the chat | the rules of the chat refuse their colours, and a move does not restyle | n |

**Open questions:** none

## Differences from the source

None - the ticket draws no screen

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/decorators.md` | entries, manifests, slots, the structure test |
| `harness-ui-components` | folders, names, which component serves; it changes in part 4 |
| `harness-settings` | the skill names files that move |
| `decaf-angular`, `decaf-angular-component`, `decaf-angular-testing` | the split of the side menu, its specs |
| `decaf-code-smells`, `code-reviewer` (reviewer) | the split |

## Sources

- `TICKET-26-12-2026-02` - binding - the order, the rules of the move
- `workdocs/ai/project/instructions.md`, Decisions - binding - a plugin owns its UI, the shared core, architecture before tests
- `workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md` - binding but for the core UI plugin and the chat, decided otherwise since
- `evidence/MAP.md`, `evidence/TRIAL.md` - binding - who uses what, and what the scripts did
