# Map of `src/ui`, 2026-12-26 at `e176f22b`

Lines are `.ts`, `.html` and styles, without specs and stories. "Users" are product files outside the folder, found by resolving every import to the file that declares the name (through the entries too).
**Drawn** says whether a route, a slot or a template of a drawn component reaches it today. "No" was checked by selector and by import: only stories and specs draw it.

| Folder | Files | Lines | Specs | Users | Drawn | Goes to | Why | Part |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `src/frontend/.../shell-menu-actions`, `workspace-sidebar-host` | 9 | 454 | 0 | shell, Settings menu, Workspace page | yes | `plugins/workspaces`, entry `ui/menu` for the actions | the ticket: a section of the side menu | 1 |
| `harness/workspaces`: `harness-workspace-sidebar`, `-sessions-list`, `workspace-session-notices.ts` | 12 | 3,174 | 2 | the sidebar host | yes | `plugins/workspaces/src/ui/components` | the side menu | 1 |
| `harness/workspaces`: service, guard, page state (`workspace-*-state`, `-activity-model`, `-session-model`, `model-choice`, `harness-session-transcript`, branch and worktree registries) | 17 | 5,671 | 5 | application (guard, two transports), files, git, terminal, the plugin | yes | `plugins/workspaces/src/ui/{services,helpers}`, entry `ui/shell` | the page of the Workspace; three plugins ask it by a contract instead | 2 |
| `harness/workspaces`: `bottom`, top bar and its host, approval selector, list, new workspace dialog | 35 | 2,775 | 4 | Workspace and Home pages, the chat binding | yes | `plugins/workspaces/src/ui/components` | the Workspace | 2 |
| `harness/workspaces`: `harness-workspaces-page`, `harness-workspace-session.page.*` | 15 | 2,305 | 4 | nobody | **no** | `plugins/workspaces/src/ui/undrawn` | the Workspace | 2 |
| `harness/workspaces`: `composer-insert`, `composer-mic`, `genui-action-events`, `session-follower`, `workspace-api`, `-new-session.registry`, `-notices`, `-page` (new), `-turn-state` | 8 | 978 | 0 | browser, chat, files, gen-ui, git, terminal, voice, workspaces, application | yes | `plugins/core/src/ui/workspace` | contracts between plugins | 3a |
| `harness/workspaces/chat-engine.ts`, `workspace-composer.ts` (new) | 1 | 56 | 0 | chat, workspaces | yes | `plugins/chat/src/ui/services` | they use the types of the chat, which the core may not import; workspaces already imports the chat | 3a |
| `harness/workspaces/harness-file-preview` | 11 | 1,132 | 3 | files, git; the application binds its mermaid token | yes | `plugins/core/src/ui/components` | two plugins | 3a |
| `harness/api` with `evals/types.ts`, `harness-memory.types.ts`, `ai/types.ts` | 10 | 4,898 | 4 | 17 plugins, the application, every screen | yes | `plugins/core/src/ui/api` | the address and token of the server, and the one client; it names the views of evals, memory and cost, so they go with it | 3a |
| `harness/modal`, `plugins`, `settings`, `theme`, inner aria, resize handle | 41 | 2,949 | 9 | 2 to 11 plugins, the application | yes | `plugins/core/src/ui/{components,plugin,preferences,theme,directives}` | many plugins | 3a |
| `harness/shell` (rest), `command-palette`, `path-input`, `types.ts` | 45 | 2,748 | 12 | nobody; `path-input` reads a class map of the breadcrumb | **no** | `plugins/core/src/ui/undrawn` | parts of a shell, of no plugin | 3a |
| `harness/projects`: scoped credentials and integrations, `scoping-validation`; `graph/run-graph-mini`, `graph-layout` | 28 | 2,530 | 8 | screens of projects and of the Workspace, none drawn | **no** | `plugins/core/src/ui/undrawn` | two plugins | 3a |
| `harness/chat`: decisions, rewind confirm, session activities | 26 | 1,477 | 7 | nobody | **no** | `plugins/core/src/ui/undrawn` | made for a conversation, but the rules of the chat plugin refuse their colours and radii, and a move may not restyle them | 3b |
| `harness/attachments` | 2 | 356 | 1 | chat, the transport of the application | yes | `plugins/core/src/ui/attachments` | two users | 3a |
| `harness/live` | 1 | 40 | 0 | two transports of the application | - | gone in step 4 of `connections`; else `plugins/core/src/ui/live` | - | 3a |
| `harness/styles`, `assets/icons` | 35 | 546 | 0 | the build, Storybook, chat, git, workspaces | yes | `plugins/core/src/ui/styles`; `src/frontend/src/assets/harness/icons` | tokens are of everybody. Angular refuses an asset outside `src/frontend` | 3a |
| `src/ui/files`: `utils.ts`, `types.ts` | 3 | 743 | 1 | chat, files, the composer contract | yes | `plugins/core/src/ui/mentions` | two plugins and the core | 3a |
| `src/ui/files`: four components, service, texts | 35 | 1,679 | 9 | nobody (the composer is in `UNUSED.md`, step 1) | **no** | `plugins/files/src/ui/undrawn` | mentions of files | 3b |
| `harness/board` | 8 | 1,660 | 2 | nobody | **no** | `plugins/board/src/ui` | its plugin | 3b |
| `harness/evals` (4 screens) | 26 | 2,769 | 8 | nobody | **no** | `plugins/evals/src/ui`; `eval-fixtures.ts` to `src/ui/testing` | its plugin; the fixtures use a type of the decisions, which would tie two plugins | 3b |
| `harness/projects` (rest), `integrations`, `graph/graph-canvas` | 39 | 5,281 | 10 | nobody | **no** | `plugins/projects/src/ui` | projects; no plugin owns the bindings of integrations or the graph of tasks | 3b |
| `harness/runners`, `memory`, `recovery` | 33 | 3,448 | 9 | the application reads the types of recovery | **no** | `plugins/runners`, `plugins/memory`, `plugins/session-auto-resume` | their plugins | 3b |
| `harness/studio`, `harness/workflow` | 74 | 9,529 | 23 | nobody | **no** | `plugins/studio-agents`, `plugins/studio-workflows` | their plugins. `plugins/workflow` is another thing: skills and roles | 3b |
| `harness/ai/cost-client.ts` | 3 | 124 | 2 | usage | yes | `plugins/usage/src/ui/transport` | its plugin | 3b |
| `harness/testing` | 6 | 1,579 | 1 | specs and stories of 12 folders | tests | `src/ui/testing`, alias `@harness/testing/*` | test support, beside the stories; two of its stubs are components the rules of a plugin refuse | 1 |
| `src/ui/stories` | 29 | 8,434 | 5 | Storybook, page specs | tests | stays | mock application and data of all plugins | - |
| `src/ui/agent` | 197 | 9,033 | 34 | nobody | **no** | stays, frozen | below | - |

33,400 of the 57,400 lines (without stories, test support and `agent`) are drawn by nobody. They move like the rest, since the owner asked for a move and taking a screen away is his word. `undrawn/` puts them where one word is enough.

## What it takes to delete `src/ui/agent`

`src/ui/agent/UNUSED.md` already has it in seven steps, each with its tests, texts and mentions, rehearsed at once in a clone. Nothing imports `@harness/agent` but tests. What this move changes there: 13 lines import the
inner aria directive and 14 the test support, and now take them from their new place; what step 1 deletes (`at-file-composer`) goes to `plugins/files/src/ui/undrawn`; `UNUSED.md` follows. To delete it: the word of the owner, then the seven steps, one commit each. No code is missing.

## Imports that would close a circle, and how each is avoided

| Circle | Avoided by |
| --- | --- |
| files, git and terminal take `WorkspaceService`, and workspaces takes files, open-in-app, side panel | `HARNESS_WORKSPACE_PAGE`, a contract of 12 members in the core; the application binds it to the service (`prepare-2.mjs`) |
| chat takes `WorkspaceApprovalMode` and the draft from the service, and workspaces takes the chat | `workspace-composer.ts`, first split from the service, then moved to the chat |
| the core takes evals and memory by the types of the client | the types go to the core with the client |
| `@decaf-ts/harness-core/ui` takes `@harness/ui`, which takes `core/ui/menu` and `/markdown` | both sides are in the core after 3a, by relative path. The two small entries stay |
| `at-file-composer` draws the composer of the chat, which reads `@harness/files` | the helpers are in the core; files takes the chat, and the chat takes nothing of files |

Links between plugins that exist today and stay: chat to gen-ui; files to gen-ui, git (types), open-in-app, side-panel; git to files, providers, side-panel; browser and terminal to side-panel; gen-ui (spec) and voice and providers to chat; workspaces to chat, files, open-in-app, side-panel. New: files to chat, only in
`undrawn/at-file-composer`. A structure test holds this list and lets it only shrink (C16).

## The first load

`undrawn/` has a `package.json` with `sideEffects: false`. The root package says so for `src/ui`, so the build leaves out what nobody draws; a plugin says `true` or nothing, and without that file its first load would gain 204 kB (measured). One more trap: a `@defer` in `plugins/gen-ui`
(`node.component.ts`) compiles its import to `import("@decaf-ts/harness-core/ui")`, which keeps every export of that entry; it takes the two components from the small entry `ui/common` instead.
