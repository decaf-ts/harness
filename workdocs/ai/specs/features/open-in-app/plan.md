# Open with becomes the plugin open-in-app and owns its screen

**Approved**: 2026-12-26 - user: "tu tá com a fila grande aí, eu acredito que dê pra paralelizar uma parte. Sempre que der pra paralelizar, você paraleliza, entendeu?" (team mode: plan review waived; verification is the team reviewer's)

These words order the queue, not this rename. The rename, the new name and "the words on the screen stay" are the owner's of 2026-12-26, recorded in the source ticket.

## Problem

The button "Open" of the Workspace belongs to the plugin `open-with`, but its screen lives in `src/ui`, the application registers it by hand and holds its calls in the client of the whole product. So `src/ui` needs an exception to
take the shared menu, and whoever changes the plugin edits four places. The name also says little: "open with" is one action of the menu of Files, not a plugin.

After this the plugin is `open-in-app`, one folder with everything it is. For a user nothing changes: same button, same words, same default editor, and who turned the plugin off still finds it off.

## Shape

It reuses the hand-over of panels to the owner of a slot (`registerPanelSlots`), the lazy loading of the bottom part of the page, `HarnessPlugin`, the shared menu, and the list of renamed plugins that already exists for the core plugin.
The rules (which application the button opens, their order, which name a stored one is) run in plain functions, reached by Vitest without a screen.

1. the application starts the plugins of its list -> `WorkspacesPlugin` (exists) - declares the slots of the page, the one of the top bar included (door 1)
2. `OpenInAppPlugin` (door 2) - gives its button to that slot with `@panel`, and its texts
3. `HarnessWorkspaceTopbarHostComponent` (exists) - loads the component and draws it with workspace, folder, default editor, address and token
4. `DcfHarnessOpenInAppButtonComponent` (new) - asks `OpenInAppClient` (new) for the applications, their icons and the launch
5. `WORKSPACE_SECTION` (exists), the workspace settings -> `OpenInAppClient` (new) - the list of editors
6. `OpenInAppController` (door 2) - answers at `/open-in-app`; Files calls the same address
7. at start, `currentPluginName` (new) in `src/backend/core/config.ts` - reads a stored `open-with` as `open-in-app`

```mermaid
flowchart LR
    A[WorkspacesPlugin] -- 1. slot --> H[HarnessWorkspaceTopbarHostComponent]
    P[OpenInAppPlugin] -- 2. panel, texts --> A
    H -- 3. inputs --> B[DcfHarnessOpenInAppButtonComponent]
    B -- 4 --> C[OpenInAppClient]
    S[WORKSPACE_SECTION] -- 5 --> C
    C -- 6 --> K[OpenInAppController]
    F[files plugin] -- 6 --> K
    N[patch, environment, command line] -- 7 --> L[currentPluginName]
```

**Names**

| What | Before | After |
| --- | --- | --- |
| folder, package, id, bundle | `plugins/open-with`, `@decaf-ts/harness-open-with`, `open-with` | `plugins/open-in-app`, `@decaf-ts/harness-open-in-app`, `open-in-app` |
| service key | `harness-open-with` | `harness-open-in-app` |
| routes | `/open-with/apps`, `/apps/:id/icon`, `/launch`, `/launch-path` | the same under `/open-in-app` |
| classes, types, constants | `OpenWith...`, `OPEN_WITH_...` | `OpenInApp...`, `OPEN_IN_APP_...`; `OpenWithApp` is `OpenInApp` |
| component, selector | `OpenWithButtonComponent`, `ngx-decaf-harness-open-with-button` | `DcfHarnessOpenInAppButtonComponent`, `ngx-decaf-harness-open-in-app-button` |
| text keys, test ids | `harness.openWith.*`, `open-with-*` | `harness.openInApp.*`, `open-in-app-*` |
| words on the screen | "Open", "Open with", "Abrir", "Abrir com" | no change |

**What a user has stored**

| Data | Where | How it goes on |
| --- | --- | --- |
| plugin turned off, on or removed in Settings | lists `plugins.disable`, `enable`, `uninstalled` of `harness.patch.json`, in the harness home | one row in the table of renamed plugins, which exists today in `src/backend/server/patch.ts`. The file gets the new name at the next change of any plugin |
| plugin turned off or on by the operator | `PLUGINS__DISABLED__N`, `PLUGINS__ENABLED__N`, options of the command line | the same table. Today it does **not** reach them: without this the plugin comes back on |
| default editor | `defaultEditor` of the workspace settings | nothing to do: it is the id of an application (`code.desktop`), not of the plugin |
| pinned applications of Files | settings of the files plugin | nothing to do: ids of applications |
| tabs, icons, list of applications | nowhere, read each time | nothing to do |

The "layer" is one row, beside the one of the core plugin. It may leave, with its test, when no installation of before this date is left.

**Another thing already has this name.** The server has a host surface called open-in-app (`src/backend/server/host/open-in-app/`, service `harness-host-open-in-app`, routes `/host/apps` and `/host/open`). Neither the keys nor the routes meet, but the two services are both
called `OpenInAppService`. They are in different packages and nothing imports both. The documents say which is which.

**The link in `node_modules`: tried.** After the rename `node_modules/@decaf-ts/harness-open-with` points at a folder that is gone, and `npm start` stops at `check:deps` with exit 1 (`evidence/link.txt`). Nobody may install, so slice 3 teaches the check that a link to a folder of
`plugins/` that is gone is only a leftover: it says "run npm install" and goes on. Nothing can be loaded through such a link. All the rest works with no link: the server reads `plugins/*` in place, and the screen, the stories and the tests read the paths of `tsconfig`.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing |
| stored data | read under the new name, table above; nothing is rewritten at start |
| readers | none new |

Data: none - nothing stored changes shape

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /open-in-app/apps` | nothing | `{ apps: [{ id, name, kind, icon }] }` | `200`, `401`, `404` with the plugin off | the callers of today; the rest `401` |
| `GET /open-in-app/apps/:id/icon` | the application | the image | `200`, `401`, `404` | same |
| `POST /open-in-app/launch` | `workspaceId`, `appId` | `{ opened, appId, appName }` | `201`, `400`, `401`, `403` from another computer, `404`, `502` | same, only from this computer |
| `POST /open-in-app/launch-path` | `workspaceId`, `appId`, `path` | the same | `201`, `400`, `401`, `403`, `404`, `502` | same, only from this computer |

`/open-with/*` answers `404`. A search of the whole repository found no user of it but the screen, Files, the mock of the stories and the tests: not the command line, the SDK, ACP, nor a skill of the creator.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the slot of the top bar | `@panel({ slot: "workspace.topbar.action", order, component, props: { hostInputs } })`; `hostInputs`: `workspaceId`, `workspacePath`, `defaultEditor`, `apiBaseUrl`, `apiToken`; nothing is drawn while the plugin is off | the plugin calling `registerWorkspaceTopbarEntry` in `start()` - the button would be in the first load of the page, and the plugin would know the inside of another page |
| 2. the name | the table "Names" | keep answering at `/open-with` - nobody calls it, and an address kept for nobody stays for ever |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the top bar has a slot (P1)

A plugin can put an action in the top bar without the application knowing it.

**Acceptance Criteria**

1. WHEN a plugin gives a panel to `workspace.topbar.action` THEN the system SHALL load its component and draw it after the button of a new conversation, by `order`, with the inputs it named
2. WHILE the plugin of the panel is off the system SHALL draw nothing in that place; WHEN it is turned on again THEN the action SHALL come back without a reload

### S2: the plugin owns its screen (P1)

Same button, from the plugin; still with the old name.

**Acceptance Criteria**

3. The button SHALL do all that the present one does: the default editor or else the file manager, the menu in its order with the icons, copy the path, the reason of a failure, nothing at all when the list cannot be read
4. The system SHALL have no file of `src/ui` or `src/frontend` that holds the button, its registration, its texts or its calls
5. WHEN the workspace settings open THEN the system SHALL offer the editors found on this computer, and none, with no error, while the plugin is off
6. The system SHALL have every text of the button in en and pt, with the words of today

### S3: the start accepts the change of name (P1)

**Acceptance Criteria**

7. IF a link of `node_modules` points at a folder of a declared workspace that is gone THEN the check of the start SHALL name it, ask for an install and exit 0
   - a link to any other place that is gone → exit 1, as today; the check with `--strict` → exit 1
8. WHEN a plugin that changed its name is listed under the old one in the environment or in the command line THEN the system SHALL read the new one
   - old in the disabled list → the plugin is off; old in the enabled list → on, and the start does not stop at an unknown name

### S4: the new name (P1)

**Acceptance Criteria**

9. The plugin SHALL answer at `/open-in-app/*` as it did at `/open-with/*`, and `/open-with/apps` SHALL answer 404
10. IF `open-with` was turned off, in Settings or by the operator, THEN `open-in-app` SHALL be off after the update
    - turned on again in Settings → on, and the file holds only the new name
11. The default editor SHALL stay the chosen one
12. WHEN a person uses "Open with" in Files THEN the system SHALL list and open the applications as before
13. The old name SHALL be only where it is meant: the row of names, its tests, the row "Open with" of the menu of Files, an example of the shared menu, the template of the environment, and the records of the past
14. The lock file SHALL hold the workspace under its new name, equal to its manifest

## Out of scope

| Excluded | Why |
| --- | --- |
| the right panel | planned apart, `workdocs/ai/specs/features/side-panel`; the ticket stays open for it |
| the names `openWith...` inside the files plugin | there "Open with" is a row of a menu, words that stay |
| joining the host surface open-in-app and this plugin | two features with one name; a decision of its own |
| the template of the environment (`.env.template`) | this task opens no `.env*`; the old name in it goes on working (AC 8). The owner's command is in `REPORT.md` |
| a look, a new option, settings of the plugin | moves and the name only |
| `BUG-25-12-2026-03`, keyboard focus of the submenu | already fixed and archived: it was the menu of Files, which uses the shared menu since then |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| a list of plugins that shows the package or the id | shows the new one | it is the name itself; the words that stay are "Open" and "Open with" | n |
| a page open during the update | the button is missing until the server and the page start again | the address changes on both sides at once | n |
| the list of applications in Settings is asked by the workspaces plugin | with the client of `open-in-app` | the application may not name a plugin; a plugin may use the `ui` of another | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Skills

In this order, for the implementer and the reviewer; the repository ones are in `workdocs/ai/skills/`.

| Skill | Why |
| --- | --- |
| `harness-plugin`, with `references/decorators.md` | slot, panel, the class and the structure rules |
| `harness-ui-components`, with `references/transport.md` and `references/menus-and-dialogs.md` | names, folder, wiring of a new `ui/`, the client |
| `decaf-angular-component` | files of a component, `@Dynamic` |
| `decaf-angular-testing` | the specs that move |
| `decaf-code-smells` (reviewer) | the template |

## Sources

- `workdocs/ai/artifacts/TICKET-26-12-2026-01-move-the-right-panel-and-open-with-to-th.md` - binding - the part of Open with: the name, the place, who turned it off, the words that stay
