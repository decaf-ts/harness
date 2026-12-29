# Implementer B: the menu of a conversation, on the screen (S4 to S6)

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for A, and part 2 of `src-ui-move` is approved. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. Nobody else works in `plugins/workspaces/src/ui`, `plugins/core/src/ui` or `src/frontend` during this.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md`; in this folder `plan.md`, `checks.md`, `REPORT.md`; the ticket `workdocs/ai/artifacts/TICKET-26-12-2026-03-the-menu-of-a-conversation-offers-every-act.md`; `workdocs/ai/reports/REPORT-conversation-menu-a.md` and `REPORT-src-ui-move-1.md`, `-2.md`; `plugins/workspaces/AGENTS.md`, `plugins/core/AGENTS.md`.
The code may have moved since 2026-12-26: search again (CodeGraph, or `graphify query`, before `grep`) and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`)

1. `harness-ui-components`, with `references/menus-and-dialogs.md`, `references/transport.md` and `references/which-component.md`
2. `harness-plugin`, with `references/updates.md` and `references/decorators.md`; `harness-settings` for the switch
3. `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, `decaf-code-smells`
4. global, when your harness has them: `accessibility-audit`, `frontend-design` (craft only), `angular`, `spec-lean` (its `references/build.md`)

## Steps of the playbook (feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. Follow `## Regression test`: when `required`, the test comes with the slice, before the code.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run the live scenario on the surface; save `after-*` evidence. Run the affected gates (flow, "Gates"; and every `checks.md` proof on the spec route).
4. Report in `REPORT.md`: what was built, the data shape, deviations, flagged decisions, the scenario's result, `## Tokens`.

No browser in this flow: the scenario is the specs, which render for real, and the owner looks at the page after. Your report goes to `workdocs/ai/reports/` (see End), not to `REPORT.md`.

## Slice 1 - the key of a row (C18)

`plugins/core/src/ui/components/menu/`, once for every menu:

- `IHarnessMenuItem.key?: string`, one letter. Drawn at the end of the row, after the check and before the chevron, in a class slot of its own, `key`: the muted token of `trail`, whose contrast is at least 4.5:1 in light and dark (`tests/unit/frontend/harness-ui/text-contrast-css.test.ts` shows how it is measured); capital; hidden from the accessible name, which `aria-keyshortcuts` completes. A row with `action` keeps its button at the end.
- `handleKeydown`, its `default`: with no Ctrl, Alt or Meta, a letter that is the key of an enabled row of that level does what a click does (`handleSelect`, so a row with `children` opens its box with the focus in it) and stops there. Compare in small letters. A box beside another reads its own level. A menu with search is not touched: the field has the focus.
- The library's dropdown may move the focus by the first letter: see what it does with a letter today, and that one press does one thing.
- README of the menu: the field, the rule, "Do not regress".

`DECAF-895 feat(core): give the rows of the menu a key`

## Slice 2 - what the list knows (C4, C23, C25)

- `HarnessUiApi` gains `workspaceBaseline()`, `pinSession`, `unpinSession`, `markSessionUnread`, `markSessionRead`, `renameSession`, `forkSession(id)`, `deleteSession(id, { stopActivity })`. The list loads `workspaceBaseline()` in place of `workspaces()`: its `items` are the same rows with activity, and it has pins and unread. `pinnedSessionIds` of the store is filled at last; `unreadSessionIds` beside it, given to `deriveGroups` as the pins are.
- Notices: `session-marks` reads the baseline of marks once for several notices in a row; `session-deleted` takes the row away for good, also with archived ones shown, and `session-removed` stays an archive. A change that arrives during a load is replayed on it, as the others: a kind more in `SessionListMutation`.
- `WorkspaceService`: `session-deleted` does what `forgetArchivedSession` does, and forgets draft, queue, fast mode and the side panel tabs of that conversation in this browser. Opening a conversation that is unread marks it as read; a refusal of that call is silent.
- The mark: a dot in the place of the state when nothing runs nor waits, with a hidden text as the state has, and the title in the weight the theme has for emphasis. A running and unread conversation shows the state and the weight.
- The mock server of the stories (`src/ui/stories/pages/workspace-mock-server.ts`) and the fixtures answer the new calls.

`DECAF-895 feat(workspaces): show pinned and unread conversations`

## Slice 3 - the rows (C19 to C22)

One function of the store gives the rows, and `row` draws them: no second place. Keys, order and what an archived one has are the table of the plan. Icons of the library: `external-link`, `app-window`, `pin`, `pinned-off`, `mail`, `mail-opened`, `pencil`, `git-branch`, `download`, `archive`, `archive-restore`, `trash`; see that each exists in the sprite, and use the one the harness already has for the same act.

- **Open in.** "New window": the address from `Router.createUrlTree(["/workspace", id], { queryParams: { sessionId } })`, `window.open(url, "_blank", "noopener")`. Applications: `OpenInAppClient` of `@decaf-ts/harness-open-in-app/ui/shell`, asked when a menu opens for the first time and kept, only while `isPluginActive("open-in-app")`; order and fallback icon by `orderMenuApps` and `kindFallbackIcon`, which go to the light entry of that plugin (they are pure). A refusal says the application and the reason with `formatLaunchFailure`. Do not copy the pinned applications of the Files tab.
  `split-view` adds a row to this box later: leave the list of children plain.
- **Pin and unread** change the store at once and go back if the server refuses, with a notice.
- **Rename**: `components/rename-dialog`, on `DcfHarnessModalComponent` with one library field, 120 bytes as the server cuts. The analog of its focus, busy state and error is the archive question (`components/archive-dialog`).
- **Fork** opens the new conversation through the page, as choosing a row does. **Export**: `downloadSessionExport` and `saveBlob` serve `/export` today, in `src/frontend/src/app/transport/harness-agent-command.transport.ts`; both callers use one function, given by `HARNESS_WORKSPACE_API`.
- Focus: closing a window gives it to the button of the row; when the row is gone, to the row after it, else to the section.

`DECAF-895 feat(workspaces): offer every action of a conversation`

## Slice 4 - delete (C24)

- The row only while `HarnessPreferencesService.workspace().deleteConversations`; `danger`, `separatorBefore`. Saving the setting updates that store, so the row follows with no reload. The settings group draws the field from the model: only the texts are new.
- `components/delete-dialog`, on the pieces of the archive question: title of the conversation; "for good"; forks stay; Archive and Export exist; what stops, by the same lines as the archive (share the function, do not copy it). First press without `stopActivity`; on `409` the window shows what runs and the next press sends it. Cancel has the focus. `DcfHarnessSettingsDeleteDialogComponent` is of the settings: look whether it serves with its inputs before you write one.
- After: the page as in slice 2.

`DECAF-895 feat(workspaces): delete a conversation from its menu`

## Texts

In `plugins/workspaces/src/ui/i18n/{en,pt}.json` (new ones; the old ones of the list stay where they are), short and plain. A key names its act. In `pt`: Abrir em, Nova janela, Fixar, Desafixar, Marcar como não lida, Marcar como lida, Renomear, Bifurcar, Exportar, Arquivar, Excluir. See how the chat and `/fork` already say it, and use the same word.

## Frontend prompt

### Slots

- ANALOG: rows with a box beside them and icons of applications, `plugins/files/src/ui/components/tab/tab.component.ts:1939` (`open-with` and its `children`); the question before an act, with focus, busy state and error, the archive one: `harness-workspace-sessions-list.component.html:689` before the move, `components/archive-dialog` after it; a switch in a settings model, `plugins/side-panel/src/shared/models/SidePanelSettings.ts:67`.
- SKILLS: the list at the top of this prompt.
- FACTS: `rowMenuItems` gives the rows (line 791 of the list before the move); the list never fills `pinnedSessionIds`; the menu ignores letters today (`default: return` of `handleKeydown`, `menu.component.ts`); the address of a conversation is `/workspace/<id>?sessionId=<id>` (`workspace.service.ts`, `navigateToRoute`); the download of an export is in `harness-agent-command.transport.ts:94`.
- BROWSER: not opened, by order of this flow: say it, with the list of what the owner must look at. It takes the place of the screenshots that rules 14 and 15 ask for.
- GATES: scoped specs with `npm run test:frontend -- <globs>`, the structure tests, the `Build` line of `checks.md`, and the whole `npm run test:frontend` once at the end. Not yours: a development server, Storybook, the integration suite beyond the files named here.

### Frontend rules (mandatory)

1. **Read first.** The repository `AGENTS.md` and the files it imports (imports are not expanded for you: project instructions), then the known pitfalls in ai-memory (`memory_query` with the area terms, `path_prefix: "gotchas/"`, then `_rules/`; read the top hits and check them against the code), then each skill in SKILLS by path (when the Skill tool answers "Unknown skill", read its `SKILL.md`). `frontend-design` serves craft only: repository skills, the analog and the existing kit win over any aesthetic preference.
2. **Reference Map before the first edit**, printed in your report: target, analog, kit primitives used, styles and tokens inherited, repository rules applied, gaps. Every line is a `file:line` of a file you opened in this run.
3. **Copy the analog.** ANALOG is the source: mirror its structure, primitives, props, spacing and class conventions. Do not choose between sibling patterns. What the analog does not cover is a `DECISION FLAGGED FOR REVIEW`, never a silent choice.
4. **Kit first.** Search the kit's barrel and exports by use-case name (confirm, risk, empty state, status) before composing generic primitives. Compose the ready sibling component through its props: no inline stand-in, no new host method, no new primitive, wrapper or stylesheet when the kit or the analog has one. A kit component you need that does not exist: stop and report.
5. **Tokens only.** No hard-coded colour, size or spacing where a token exists; classes live where the repository keeps them (theme file, CSS module); dark variants included.
6. **Labels never wrap** on tabs, segments and buttons; at narrow widths change the layout (stack), not the label.
7. **Accessibility, WCAG 2.2 AA, without being asked.** Semantic HTML before ARIA; accessible names unique per row (include the item name); an icon-only button has a translated `aria-label` and a visible tooltip; visible focus, and focus lands on a sensible control after an action removes or changes the focused one; contrast at least 4.5:1, dimmed states included; targets at least 24x24 CSS px; full keyboard operation; `prefers-reduced-motion` respected.
8. **Cursor.** `pointer` on enabled clickable controls, `not-allowed` on disabled ones, through shared styling where practical.
9. **States and feedback.** Loading, empty, error and success for every data-driven view; destructive actions confirm; forms validate inline, message tied to the field. Copy is for the end user: a button names its action, an error says what happened and how to fix it.
10. **Localization.** Every new or changed string in every locale catalogue the repository ships; no raw enum or status value on screen, and an unknown value falls back safely.
11. **No reflex decoration:** no tracked-out caps eyebrow, middle-dot meta string, trailing arrow on links, numbering on non-sequences, gradient wash, identical cards with one radius and one grey shadow.
12. **Scope.** Edit only where the task names. Public API, events and timing stay as they are unless the task says otherwise.
13. **Tests and docs travel with the change.** Component tests follow the repository's test skill: render for real, never mock the framework's hooks, a test changes only with the claim it proves. Update the component README and story where the repository keeps them; doc comments follow the common rule on code documentation.
14. **Gates.** Run only GATES, in the foreground, one at a time, and report each duration. Run them only when the implementation is finished, not during the work. When a gate fails, fix the cause and run it again, repeating until it passes; a gate that cannot be made to pass is reported as failing with its output, never skipped or weakened. The package manager comes from the lockfile, never assumed. The full suite, heavy builds and the owner's dev server are not yours to run unless GATES lists them.
15. **Visual verification, per BROWSER.** A task that changes a screen is delivered with BEFORE and AFTER screenshots.
    - `delegate verifies`: check for a live dev engine first and never start a second one on the same data. BEFORE the first edit, screenshot the area to be changed (BEFORE); after the change, screenshot the same states again (AFTER), plus the analog. Each at a wide and a 390 px width, light and dark (a "dark" screenshot must be dark: check it), plus a keyboard walk; stop what you started, by PID only. Save every screenshot and other task evidence in the flow folder's `evidence/` directory (the spec folder's `<spec>/evidence/`, or in the bug/ticket route the task folder's `workdocs/ai/tasks/<task>/evidence/`; create it when missing): they travel with the flow folder, archive move included. A new screen has no BEFORE: say so. If the BEFORE shot was missed, take it from the base revision, never by discarding work in the tree. If the app cannot be run, stop short of claiming done: report `not visually verified` with the reason.
    - `not opened`: say plainly that the page was not opened in a browser and list the URLs and states the owner must check.
    - Typecheck and tests passing is not visual verification.

### Frontend report (added to the completion summary)

Reference Map; deviations from the analog and why; quality checklist (decoration, states, accessibility), each `verified` or `not checked`; BEFORE and AFTER screenshot paths in the flow folder's `evidence/` directory (`<spec>/evidence/`, or `workdocs/ai/tasks/<task>/evidence/` on the bug/ticket route), paired by state, or `not visually verified - check <list>`; kit findings worth a ticket; flagged decisions.

## Before the end

C4, C18 to C25, the specs of every other user of the menu (files, git, open-in-app, providers, side-panel, browser), `npm run test:frontend` once, `Build`, `npm run storybook:types`. Then the READMEs of the changed components, `plugins/core/AGENTS.md`, `plugins/workspaces/{AGENTS.md,README.md}`, the skill `harness-ui-components` (`references/menus-and-dialogs.md`: the key), `workdocs/5-HowToUse.md` and the user guide, `workdocs/ai/specs/STATE.md` (door 6), `PARITY.md`.

## Working rules

- The owner refuses excess: no option, class, route or file that the plan does not name.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file with a change that is not yours: leave it out, or commit only your part, and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start (`ps`), and wait. Between commits run only what you touched.
- Never loosen a rule of a structure test nor add to its table of pending work. After a change in a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- Before a run that boots the server, build what you changed: `npm --prefix plugins/<folder> run build`, and `npm run build` when `lib` is older than `src/backend` or `src/shared`. Nothing that a build makes is committed.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, deleting a folder by force from the shell (use `git rm`), `amend`; opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; reading or deleting the data of the running application (`.harness/` of the repository): every test has its own temporary folder.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-conversation-menu-b.md`: base commit and commits; the Reference Map; what was built; the output line of each check and of `Build`; what differs from the plan; quality list (states, accessibility, texts), each `verified` or `not checked`; `not visually verified`, with what the owner must try, one line each: every row by click and by key, in an active and in an archived conversation; two windows; 390 px; light and dark; delete with something running; the setting on and off;
documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged. Paths of the Workspace are the ones after parts 1 and 2 of `src-ui-move`.

- plugins/core/src/ui/components/menu/{menu.component.ts,menu.component.html,menu.component.spec.ts,theme.ts,README.md}
- plugins/workspaces/src/ui/services/session-list.store.ts
- plugins/workspaces/src/ui/services/workspace.service.ts
- plugins/workspaces/src/ui/services/workspace.service.spec.ts
- plugins/workspaces/src/ui/components/{row,pinned,conversations,list}/*
- plugins/workspaces/src/ui/components/{rename-dialog,delete-dialog}/*
- plugins/workspaces/src/ui/components/archive-dialog/*
- plugins/workspaces/src/ui/i18n/{en,pt}.json
- plugins/workspaces/src/ui/public-api.ts
- plugins/open-in-app/src/ui/shell.ts
- src/ui/harness/api/harness-api.service.ts
- src/ui/harness/api/types.ts
- src/ui/harness/workspaces/workspace-api.ts
- src/ui/harness/settings/harness-preferences-api.ts
- src/ui/testing/harness-fixtures.ts
- src/ui/stories/pages/workspace-mock-server.ts
- src/frontend/src/app/services/harness-api.client.ts
- src/frontend/src/app/transport/harness-agent-command.transport.ts
- src/frontend/src/assets/i18n/{en,pt}.json
- workdocs/ai/skills/harness-ui-components/references/menus-and-dialogs.md
- workdocs/5-HowToUse.md
- workdocs/ai/specs/STATE.md
- plugins/{core,workspaces}/AGENTS.md
- plugins/workspaces/README.md
- PARITY.md
