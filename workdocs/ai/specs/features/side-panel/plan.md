# The side panel becomes a plugin, first as a copy nobody uses

**Approved**: 2026-12-26 - user: "Pronto, despache para fazer, manda Claude P fazer. E o planner, se precisar de um, usa um subagent com Opus."

It orders step A (the copy). Step B (the switch) waits for the owner's word.

## Problem

The panel at the right of the Workspace lives in `src/ui`, the place of what has not moved to a plugin yet. It reads the Workspace by
itself, so no other page can show it, and it cannot use the shared menu, so it keeps one written by hand. About 2,500 lines are in the
wrong place, and any move in the middle of other work risks the panel the owner uses every day.

After step A nothing changes for a user: a complete and tested copy waits in `plugins/side-panel`. After step B, any page can show the panel.
## Shape

It reuses the present code and its specs line by line, `ngx-decaf-harness-menu` and `HarnessPlugin`. The rules (which panel is on screen, who takes
the tabs of a draft) stay in the state service, which the front-end specs reach without a screen.

1. the page gives session, workspace and folder -> `registry.ts` (door 1) - the last page registered is on screen; its disposer gives the panel back to the one before
2. `DcfHarnessSidePanelStateService` (new) - the same service, reading the page of the registry in place of `WorkspaceService`; keeps tabs, panes and open state of each session
3. files, git, terminal and browser give entries and requests -> `registry.ts` (door 1) - same functions and signatures as today
4. `DcfHarnessSidePanelTabsComponent` (new) - draws strips, launcher, panes and the shared menu, and mounts the content
5. out: `closed`, `restore`, `unsaved` and the other hooks of each entry (exists), as today

```mermaid
flowchart LR
    P((page)) -- 1. session, workspace, folder --> R[registry.ts]
    E((content plugins)) -- 3. entries and requests --> R
    R -- 2. page on screen --> S[DcfHarnessSidePanelStateService]
    S -- 4. tabs and panes --> T[DcfHarnessSidePanelTabsComponent]
    T -- 5. hooks --> E
```

**The files of the copy** (`plugins/side-panel/src/ui/`)

| New file | From (`src/ui/harness/right-panel/`) | How |
| --- | --- | --- |
| `registry.ts` | `harness-right-panel/right-panel.registry.ts` | as is, plus the page of door 1 |
| `services/state.service.ts`, `.spec.ts` | `right-panel-state.service.ts`, `.spec.ts` | reads the page; the tabs of a draft never pass to another page |
| `helpers/split-tree.ts`, `.spec.ts` | `harness-right-panel/split-tree.ts`, `.spec.ts` | as is |
| `components/tabs/tabs.component.ts`, `.html`, `.spec.ts`, `theme.ts`, `README.md` | `harness-right-panel/harness-right-panel.component.*`, `theme.ts`, `README.md` | reads the page; the shared menu; the removal of the old key `dcf-harness-right-panel-tabs` stays out, already done |
| `components/tabs/tabs.hooks.spec.ts` | `harness-right-panel/harness-right-panel.hooks.spec.ts` | as is, but for the page |
| `plugin.ts`, `shell.ts`, `public-api.ts` | - | the class, the light entry, the full entry |

Package files: `package.json`, `tsconfig.json`, `eslint.config.js`, `.gitignore`, `LICENSE.md`, `README.md`, `AGENTS.md`, `src/index.ts`, `src/backend/index.ts`, `src/backend/bundle.ts` (empty bundle, as in the chat).

**Left out of the copy, on purpose**

| Part | Why | In step B |
| --- | --- | --- |
| `lazy-component.ts`, `plugin-activity.ts` | general tools with state in the module, used by core, providers, git, usage, dummy and the bottom part. A second copy would hold a second list of active plugins | move inside `src/ui/harness/plugins/`, exported by `@harness/ui` with the same names. The copy imports them from `@harness/ui` today |
| `leave-workspace.guard.ts` | it knows the address `/workspace/:id`: it is of the Workspace, not of the panel | moves to `src/ui/harness/workspaces/` |
| `harness-right-panel-stub/` | an empty state for two cards, Sites and Side conversation | not needed: the two entries give `DcfEmptyStateComponent` of the library with `data` |

**How it exists without being used.** `decaf.plugin.reference: true` in its manifest: the generated list, the search of the server and `mmpm` skip it. That mark means "an example";
here it is a loan until step B. The structure rules hold for it in full, except paths and Tailwind, which they do not ask of a reference. `private: true` keeps it out of a release.
Two exact lists in tests change (`plugin-list.test.ts`, `agents-module-map.test.ts`) and one exception is added (`settings-empty-state.test.ts`: the launcher is not a settings card).

**Resolution, tried in a clean copy of the repository.** No install and no link: the copy imports only relative files, `@harness/ui` and `@decaf-ts/harness-core/ui`,
which `src/frontend/tsconfig.spec.json` already maps, and that file and `angular.json` already take `plugins/*/src/ui/**/*.spec.ts`. The lock file needs the new
workspace, or `npm ci` refuses the repository (`Missing: ... from lock file`): a script writes the two entries, without npm. After pulling, the owner may run
`npm install --legacy-peer-deps` to get the link in `node_modules`; nothing of step A needs it.

**Import rules**

| Who | May |
| --- | --- |
| `plugins/side-panel/src/ui` | `@harness/ui` (preferences, API address and token, resize handle, lazy loading, active plugins), `@decaf-ts/harness-core/ui`, the library. Never `WorkspaceService`, another plugin, `src/frontend` |
| `registry.ts` | nothing at run time but `@angular/core`; from `@harness/ui` types only, so that `src/ui` can import it in step B without a circle |
| `ui/shell` | plugin class, registry, state service: no component, so the panel stays out of the first load |
| everybody else | step A: nothing, no file outside the plugin names it. Step B: plugins and application: `/ui/shell`; the page model: `/ui`; `src/ui`: only `/ui/registry` |

**Changes underneath:** nothing in step A. In step B the panel follows the page registered, not the Workspace.

Data: none - nothing stored is touched

## Surface

None - nothing consumed outside

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. how a page gives its context | `registerRightPanelPage(page: RightPanelPage): () => void` with `{ sessionId(): string \| null; draftSessionId?(): string \| null; workspaceId(): string \| null; workspacePath(): string \| undefined; hasSession?(id: string): boolean }` | an input of the component - the shell of the application and the terminal read the state service while the panel is not on screen; a token - holds one page for the whole application |
| 2. package and names | `@decaf-ts/harness-side-panel`, id `side-panel`, `ngx-decaf-harness-side-panel-tabs`; the registry keeps its `RightPanel` names | new names in the registry - step B would change every line of its users and not only the import |

The Workspace, in step B, in `start()` of `plugins/workspaces/src/ui/plugin.ts`, for the whole life of the plugin (which is locked), so it is always the page underneath:

```ts
const workspaces = inject(WorkspaceService);
inject(DestroyRef).onDestroy(
  registerRightPanelPage({
    sessionId: workspaces.activeSessionId,
    draftSessionId: workspaces.draftSessionId,
    workspaceId: workspaces.activeWorkspaceId,
    workspacePath: () => workspaces.activeWorkspace()?.path,
    hasSession: (id) => workspaces.sessions().some((session) => session.sessionId === id),
  })
);
```

Another page registers itself when it opens and disposes when it closes. The proof in step A is a page with a session and a folder and no workspace.
- Nothing else in this change is hard to reverse

## Criteria

### S1: the plugin exists and nobody uses it (P1)
**Acceptance Criteria**

1. The plugin `side-panel` SHALL follow every structure rule of plugins, with no row in the table of pending work
2. The system SHALL leave it out of the generated list of plugins, of the search of the server and of the start of `mmpm`
3. The system SHALL have no file outside `plugins/side-panel` that imports it, and `src/ui/harness/right-panel/` SHALL be the same as at the base commit
4. The lock file SHALL hold the workspace, equal to its manifest

### S2: the copy does what the panel does (P1)
**Acceptance Criteria**

5. The copy SHALL pass every test of the present component, hooks, state and split tree (38), with the same titles
6. The light entry SHALL import no component, and `registry.ts` SHALL import nothing of `@harness/ui` at run time

### S3: any page can show it (P1)
**Acceptance Criteria**

7. The plugin SHALL not name `WorkspaceService`
8. WHEN a page with a session, a folder and no workspace registers THEN the panel SHALL follow its session; WHEN it leaves THEN the panel SHALL follow the page before it
9. IF another page is on screen THEN the system SHALL leave a draft its tabs, and each hidden tab its own workspace and folder, also when it has no workspace

### S4: the shared menu (P1)
**Acceptance Criteria**

10. WHEN the user right clicks a tab THEN the system SHALL show `ngx-decaf-harness-menu` with the entries of the plugin, Close, Close others and Close all, the third one disabled in a pane with one tab
11. WHEN the user chooses a row THEN the system SHALL act on the tab that was right clicked, also after the menu closed

## Step B, on the owner's word, in ONE commit

First port what changed in the old folder since the copy: `git diff <commit of slice 2> HEAD -- src/ui/harness/right-panel`. Then, in this order:

1. **Move** `lazy-component.*` and `plugin-activity.*` to `src/ui/harness/plugins/`, `leave-workspace.guard.*` to `src/ui/harness/workspaces/`; correct `src/ui/harness/public-api.ts`, `src/frontend/src/test-setup.ts` and, in `src/ui/harness/workspaces/`, `composer-mic.registry.ts`, `workspace-branch.registry.ts`, `workspace-worktree.registry.ts`, `bottom/bottom.registry.ts`, `bottom/bottom.component.ts` and its spec.
2. **Turn on**: take `reference` and `private` out of `plugins/side-panel/package.json`; a catalogue entry in its bundle (`p9m-catalogue-live.test.ts` asks one of each plugin); `src/backend/core/config.ts` (default and locked lists); root `package.json` (dependency, `build:plugins`); `package-lock.json`; `/ui`, `/ui/shell` and `/ui/registry` in `src/frontend/tsconfig.json`, `tsconfig.spec.json` and `src/app/plugins/tsconfig.browser-app.json` (with `include` and `exclude`); `src/frontend/src/tailwind.css`; `npm run plugin-list`.
3. **Bind the Workspace**: `plugins/workspaces/src/ui/plugin.ts` (above) and `slots.ts`.
4. **Change the import** (and the two class names) in: `src/frontend/src/app/`: `components/shell/root-shell.component.ts`, `app.config.ts`, `pages/workspace/WorkspacePageModel.ts`, `plugins/inspector-panel.registration.ts`, `plugins/panel-stubs.registration.ts` (stub out), comment of `components/shell-menu-actions/menu-actions.registry.ts`; `src/ui/harness/workspaces/`: `workspace.service.ts`, `harness-workspaces-page/*.component.ts`, `harness-workspace-sessions-list/*.component.ts`, `leave-workspace.guard.ts`; `plugins/`: `browser/src/ui/panels.ts`, `files/src/ui/panels.ts`, `files/src/ui/services/{chat.service,tabs}.ts`, `git/src/ui/helpers/host.service.ts`, `terminal/src/ui/panel/{terminal-panel.service,terminal-tabs}.ts`; selector in `src/frontend/src/global.scss` (the search field of the launcher).
5. **Their specs**, which also register a page: `root-shell.component.spec.ts`, `root-shell.panel-state.spec.ts`, `plugin-panels.spec.ts`, `workspace.service.spec.ts`, the specs of the two components of item 4, `plugins/core/src/ui/plugin/provide.spec.ts`, and `plugin.spec.ts` of browser, dummy, files, git, terminal and workspaces, `files/.../chat.service.spec.ts`, `terminal-panel.service.spec.ts`.
6. **Node tests**: `plugin-list.test.ts` (list, references, a contract for the five files of the application), `boot-config.test.ts`.
7. **Delete** `src/ui/harness/right-panel/` and its lines in `public-api.ts`.
8. **Documents**: root `AGENTS.md` (map, locked plugins, what `src/ui` may import), `instructions.md`, `README.md`, `PARITY.md`, `DESIGN.md`, `src/ui/harness/README.md`, `src/backend/plugins/AGENTS.md`, `plugins/files/{README,AGENTS}.md`, skills `harness-plugin` and `harness-ui-components` (`which-component.md`); the ticket gets what is left (Open with).

Nothing was lost when: `git grep -n "harness/right-panel\|HarnessRightPanelComponent\|DcfHarnessRightPanelStateService"` finds nothing outside `workdocs`; the 38 titles plus those of the guard, lazy loading and activity still run; the
whole front-end suite, `tests/unit` and the three type checks pass; the production build has the panel in no chunk of the first load; and the owner tries: open, close and reopen a tab, drag to split, right click, Ctrl+P with the terminal focused, unsaved file on Close and on leaving, a new conversation with a tab open, archive a session with a terminal, a terminal of the agent, the narrow window.

## Settings, proposed (the owner chooses; nothing of them in step A)

| Option | Default, as today | Where it is in the code |
| --- | --- | --- |
| How many closed tabs "New tab" remembers | 8 | `PANEL_RECENTLY_CLOSED_MAX` |
| Open the panel in a new conversation | off | `isOpen()`: closed until it has a tab |
| Close the panel with its last tab | on | `shutIfEmpty()` |

The contract asks nothing of a plugin with no settings, so step A has no model, route or empty section. The options come with step B or after it.

## Out of scope

| Excluded | Why |
| --- | --- |
| step B, the settings, "Open with" | owner: only on his word |
| a second page in the product | the copy only proves that it can be done |
| texts moved to the plugin | the keys `harness.workspace.rightPanel.*` are also of the terminal, files, browser and bottom part |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| a page with no workspace and no session | gives an id of its own in `workspaceId` | an unsaved conversation is kept by workspace, today and here; two pages with one session show the same tabs | n |
| the default editor | still read from the preferences | a setting of the application, not of a page | n |

**Open questions:** none blocks step A.

- `blocks go-live` - the three settings above
- `open` - Sites and Side conversation in step B: keep the two cards with the empty state of the library (recommended), or take them out

## Differences from the source

None - no source draws a screen

## Skills

Read in this order by the implementer and the reviewer; the repository ones are in `workdocs/ai/skills/`.

| Skill | Why |
| --- | --- |
| `harness-plugin` (with `references/decorators.md`) | a new plugin and its structure rules |
| `harness-ui-components` | names, folders, the shared menu |
| `harness-settings` | why step A has no settings section |
| `decaf-angular`, `decaf-angular-component`, `decaf-angular-testing` | the component of the copy and its specs |
| `decaf-code-smells` (reviewer) | review of the template |

## Sources

- request of the owner, 2026-12-26 - binding - the two steps, the plugin, locked, with settings, serving other pages
- `workdocs/ai/artifacts/TICKET-26-12-2026-01-move-the-right-panel-and-open-with-to-th.md` - binding - what the panel is and who owns it
