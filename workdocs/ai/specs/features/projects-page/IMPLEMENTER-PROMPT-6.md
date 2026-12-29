# Implementer, slice 6: the settings of a project

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-5.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** In the page of a project a person changes its facts, folders, defaults, keys and integrations, pauses or archives it, and sees who changed what; new conversations start with its defaults and use its keys.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/projects-page/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; `harness-settings`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The base, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/projects.png`, then `workdocs/ui-ux-proposal/mockups/projects.html`. Regions, their order and what each part shows come from there; colour, font, size, radius and spacing never do.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`, the tables of the card, the row, the button and the window.
3. `plugins/projects/src/ui/components/harness-project-settings/` whole. It is the screen, and it is changed, not made again.
4. `plugins/core/src/ui/undrawn/harness-scoped-credentials/README.md` and `harness-scoped-integrations/README.md`; `plugins/projects/src/ui/components/harness-integrations/README.md`.
5. `plugins/workspaces/src/ui/services/conversation.service.ts`, `resolveModel` and `setNewSessionMode`; `plugins/workspaces/src/ui/helpers/model-choice.ts`, `startingModel`; `plugins/workspaces/src/ui/components/chat/chat.component.ts`, the `effect` that calls `setNewSessionMode`.
6. `src/backend/core/scoping/EffectiveBindingResolver.ts`, `scopeChain`; `src/backend/server/services/SessionsApiService.ts`, `runTurn`; `src/backend/core/agent/AgentLoopService.ts`, `credentialScopeOf`.

The settings of a project are in no image. They take the arrangement of `projects`: list at the left, inspector at the right, and in the centre the cards of `MOULD.md`, title above each card. They are **not** a section of Settings.

## Server

- `Project` gains `defaults?: { provider?: string; model?: string; approvalMode?: "agent" | "edits" | "auto" | "full" }` (`@prop()`), in `ProjectView` and `UpdateProjectRequest`, there and in `plugins/core/src/ui/api/types.ts`. A model with no provider, or a mode that is none of the four, is `400`; `defaults: null` takes them out; the whole object is written, never merged.
- `EffectiveBindingResolver.scopeChain`: with a `workspaceId` and no `projectId`, the project of the folder (`ProjectService.projectOf`) comes first in the chain. A failure of that question leaves the chain as today.
- `SessionsApiService.runTurn` gives `workspaceId` and `projectId` of the conversation in the options of `AgentLoopService.runTurn`. With no key in the chain the default one is used, as `PerRequestScopedCredentialResolver` does.

## New conversations

- `HARNESS_WORKSPACE_API` (`plugins/core/src/ui/workspace/workspace-api.ts`) gains `workspaceProject(workspaceId: string): Promise<ProjectView | null>`: `GET /workspaces/:id/projects`; one project is it, none or more is `null`. `HarnessApiClient` implements it.
- `WorkspaceService`: `readonly projectDefaults = signal<ProjectView["defaults"] | null>(null)`, read when the active folder changes and when the item `Project` changes; a failure is `null`.
- `IModelMemory` gains `project?: IModelRoute | null`. In `startingModel`: `const project = findModel(models, memory.project) ? memory.project : null; const remembered = used ?? project ?? workspace ?? saved;`, and the rest as today: a model of the project that is not offered any more is as if there were none, and the last one of the folder is taken, not another of the same provider. `resolveModel` gives it when `projectDefaults` has a provider and a model.
- The `effect` of `chat.component.ts`: `const mode = this.page.projectDefaults()?.approvalMode ?? this.preferences.general().sessionPermission;` (`page` is the `WorkspaceService` the component already has). A wide mode is asked with the first message, by the path that exists.

## The map of the screen

`HarnessProjectSettings` gains `readonly projectId = input<string | null>(null)` and `readonly savedEvent = output<void>()`; with an id it reads `projectDetail(id)`, draws no selector and no panel that opens and closes. The page draws it in the centre for `view=settings` and adds "Settings" to the group of the title line. In its `theme.ts` only `root` ← `harnessSettingsCardsClass` and the text slots stay.

| Card, in order | Part | Component of the kit and its props | Text key | Drawn already at |
| --- | --- | --- | --- | --- |
| "About" | each field | `ngx-decaf-harness-settings-card` with `title`; `ngx-decaf-harness-settings-item` `[label] [helperText]` with the control in it: `ngx-decaf-input` for name, key, branch and billing code, `ngx-decaf-text-area` for the description | `harness.projects.settings.about`, `harness.projects.field.*` | `plugins/remote/src/ui/components/settings/settings.component.html:3` |
| "About", last line | Save | `ngx-decaf-button` `color="primary" size="small"` in an item with no label, at the right; disabled with nothing changed or while saving | `harness.common.save` | `plugins/agents/src/ui/components/notes/notes.component.html:36` |
| "Folders" | one line for each | `ul` with `harnessSettingsRowsClass`; `ngx-decaf-harness-settings-item` `[theme]="harnessSettingsRowTheme" [literal]="true" [label] [helperText]`; `ngx-decaf-badge` `size="small" shape="rounded" fill="light" color="light"` "main"; icon button `fill="outline" color="default" size="small" [className]="harnessSettingsRowButtonClass"` with `ngx-decaf-icon name="trash"` | `harness.projects.detail.*`, `harness.projects.folder.remove` | `plugins/commands/src/ui/components/list/list.component.html:66` |
| "Folders", last | add a registered one, add one from the disk | `ngx-decaf-harness-workspace-picker`; `ngx-decaf-harness-folder-field` and "Add folder", as the window of slice 4 | `harness.projects.folder.*` | slice 4 |
| "New conversations" | default model | item with `ngx-decaf-select`, options from `aiProviders()` of `HARNESS_PROVIDERS_API` (`@decaf-ts/harness-core/ui/common`), value `<provider>/<model>` split at the first `/`, text `<provider> / <model>`, first option "No default" | `harness.projects.settings.model` | the default model of the workspace settings |
| "New conversations" | default mode | item with `ngx-decaf-select`, five options: "No default" and the four modes, with the texts that exist, `settings.preferences.sessionPermission.options.<mode>` | `harness.projects.settings.mode` | the mode of the general settings |
| "Keys" | the panel | `ngx-decaf-harness-scoped-credentials` `scopeKind="project" [scopeId] [workspaceId]` | its own | it exists, undrawn |
| "Integrations" | the panel | `ngx-decaf-harness-scoped-integrations`, the same inputs | its own | it exists, undrawn |
| "Budget" | limit, spent, bar | item with the text and `ngx-decaf-progress`; button "Change budget" `fill="outline" size="small"` → `/usage?view=budgets&project=<id>`, disabled while the usage plugin is off, with the reason as `helperText` | `harness.projects.settings.budget*` | the inspector |
| "Work of this project" | Paused | item with the switch and the window of slice 4 | `harness.projects.inspector.paused*` | slice 4 |
| "Work of this project" | Archive or Restore | item with `ngx-decaf-button` `color="danger" size="small"` (Restore `fill="outline"`); asked with `presentModalConfirm`, as `plugins/commands/src/ui/helpers/confirm.ts` | `harness.projects.archive.*` | there |
| "Changes" | who, what, when, 10 first | `ngx-decaf-harness-settings-rows` with `[rows] [total] [moreError] (moreEvent)`, one item each; `HarnessUiApi.changes("project", id, page, 10)` | `harness.projects.changes.*` | `plugins/workspaces/src/ui/services/archived.store.ts` and its list |

The window of slice 4 for the pause is moved to one `ng-template` of the page and given to both places: not written twice. The visibility field and the confirmation of a new folder over the old one (`pendingWorkspaceChange`) leave.
In the inspector of the page: the line "Keys" (`harness.projects.settings.keys`) with a button that leads to `view=settings`, and the line "Defaults" with the model and the mode, or "No default".

Moving a folder of another project: the `409` of the server has the name; ask with `presentModalConfirm`, `harness.projects.folder.moveConfirm`, then send `move: true`.
A failure of any action stays in an `ngx-decaf-alert` over the card it belongs to, and what was typed stays. A key in use shows beside the key.

## States

Loading and failure with Retry: the first card. Nothing changed yet: `ngx-decaf-harness-settings-empty` with `harness.projects.changes.none`. An archived project: every field is disabled but Restore, and the text says why. A limited device: fields disabled after a `403`, with the reason.

| Key (`plugins/projects/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.projects.view.settings` | Settings | Configurações |
| `harness.projects.settings.about` | About | Sobre |
| `harness.projects.settings.billing` | Billing code | Código de cobrança |
| `harness.projects.settings.billingHint` | Written in the statement and in the export. | Escrito no extrato e na exportação. |
| `harness.projects.settings.start` | New conversations | Novas conversas |
| `harness.projects.settings.model` | Model | Modelo |
| `harness.projects.settings.mode` | Approval mode | Modo de aprovação |
| `harness.projects.settings.none` | No default | Sem padrão |
| `harness.projects.settings.keys` | Keys | Chaves |
| `harness.projects.settings.keysHint` | A key of the project is used before the one of the folder and the general one. | Uma chave do projeto é usada antes da chave da pasta e da geral. |
| `harness.projects.settings.openKeys` | See keys | Ver chaves |
| `harness.projects.settings.defaults` | Defaults | Padrões |
| `harness.projects.settings.budget` | Budget | Orçamento |
| `harness.projects.settings.budgetChange` | Change budget | Alterar orçamento |
| `harness.projects.settings.budgetOff` | Turn the usage plugin on to change it. | Ligue o plugin de uso para alterar. |
| `harness.projects.settings.work` | Work of this project | Trabalho deste projeto |
| `harness.projects.settings.archivedHint` | This project is archived. Restore it to change it. | Este projeto está arquivado. Restaure para alterar. |
| `harness.projects.folder.moveConfirm` | This folder belongs to the project {name}. Move it to this one? | Esta pasta pertence ao projeto {name}. Mover para este? |
| `harness.projects.folder.move` | Move | Mover |
| `harness.projects.archive.title` | Archive {name} | Arquivar {name} |
| `harness.projects.archive.action` | Archive | Arquivar |
| `harness.projects.archive.text` | It leaves the list and starts nothing. Tasks, conversations and costs are kept. | Ele sai da lista e não inicia nada. Tarefas, conversas e custos são mantidos. |
| `harness.projects.changes.title` | Changes | Alterações |
| `harness.projects.changes.none` | No change yet. | Nenhuma alteração ainda. |
| `harness.projects.changes.person` | You | Você |
| `harness.projects.changes.device` | Device {name} | Dispositivo {name} |
| `harness.projects.changes.program` | The program | O programa |
| `harness.projects.changes.create` | Created | Criado |
| `harness.projects.changes.update` | Changed: {fields} | Alterado: {fields} |
| `harness.projects.changes.pause` | Paused | Pausado |
| `harness.projects.changes.resume` | Resumed | Retomado |
| `harness.projects.changes.archive` | Archived | Arquivado |
| `harness.projects.changes.restore` | Restored | Restaurado |

## Tests first

`plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.component.spec.ts`: rewrite for the cards in order and add: "saves only what changed and keeps what was typed when refused"; "a key in use shows beside the key"; "adds, takes out and moves a folder, asking before a move"; "saves and clears the defaults"; "keys and integrations are of this project"; "leads to the budget, and says why not while the usage plugin is off"; "archives after the question and restores"; "the changes come by page"; "an archived project only restores"; "no accessibility violation".
`plugins/workspaces/src/ui/helpers/model-choice.spec.ts` (new): "the order is the model in use, the project, the folder, the saved one"; "a model of the project that is not offered gives the one of the folder". `conversation.service.spec.ts` (add): "a new conversation starts with the model and mode of the project, and one with a message keeps its own".
`tests/integration/core/scoping/effective-resolution.test.ts` (add): "a folder asks its project first". `tests/integration/server/project-credentials.test.ts` (new, as `per-request-credential-end-to-end.test.ts`): "a conversation of a folder uses the key of its project, else of its folder, else the general one".
`tests/integration/server/projects-http.test.ts` (add): the defaults, `400` and cleared.

## Checks

```bash
npm --prefix plugins/projects run build && npm --prefix plugins/workspaces run build && npm run build
npx vitest run tests/integration/core/scoping tests/integration/core/agentic tests/integration/server/project-credentials.test.ts tests/integration/server/per-request-credential-end-to-end.test.ts tests/integration/server/projects-http.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts' '../../../plugins/workspaces/src/ui/**/*.spec.ts'   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/projects/src/ui/components/harness-project-settings   # prints nothing
```

## Documentation in the same change

README of the settings and of the page; `plugins/workspaces/README.md` (what a new conversation starts with); `plugins/projects/AGENTS.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- `workdocs/ai/specs/features/teams/SCREENS.md` holds whole. The map above is the screen: nothing outside it is drawn.
- No new component. Only the components named in the map, from the library, the core plugin and this plugin.
- Style only in the `theme.ts` of the component, as Tailwind utilities and `var(--dcf-harness-*)` tokens of `plugins/core/src/ui/styles/TOKENS.md`, with the `dark:` pair in the same string. No literal colour, no size by hand, no `style`, no BEM or semantic class, no `[unstyled]` button of action, no `className` of look on a select or an input. A slot that nothing uses any more is removed from the interface and the map.
- Action buttons at the right, the main one last. In a window they go in `<div dcfModalFooter>`, with no class.
- Every text is a key, in `en` and in `pt`, written here. No raw text in a template.
- Contrast of 4.5:1 or more in light and dark; every action by keyboard; it holds at 390 px.
- No browser, development server, Storybook or Playwright. In the report write "not seen in a browser".
- Specs render the real component with `TestBed`, select by role, `data-testid` or data attribute, and never replace a component of the kit by a mock.

## Refused

- A secret typed or shown here: the panel keeps references only.
- A second form of budget: the usage plugin owns it.
- Changing the mode of a conversation that exists.
- A second model, service, route or setting for something that exists. The owner of each decision is in `plan.md`.
- A connection, an event stream or a timer that asks the server for a state.
- A looser rule or a longer list in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>`, then `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product. The texts in Portuguese are only in the `pt` catalogues.
- One test run at a time. Run only the files named here, not the whole suite.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes; `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` print nothing; `npx eslint <the files you changed>` prints no error.
2. Write `workdocs/ai/reports/REPORT-projects-page-6.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
