# Implementer, slice 4: the windows

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Start only when slice 3 is committed and approved. The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside slices 6, 7a and 7b. Never beside 5.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C54 to C60) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/decorators.md`
2. `harness-settings`, with its four references
3. `harness-ui-components`, with its three references
4. `decaf-angular`, `decaf-angular-renderer` (`references/decorators-engine-contract.md`), `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`
5. global: `frontend-design`, `accessibility-audit`, `typescript`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C54 to C60) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- `plan.md`, "Windows" says each window, its size and how it is left. It binds.
- `GET /agents/tools`, `GET /skills`, the versions, restore and test routes exist since slice 2.
- The bench of the old screens is in `plugins/agents/src/ui/components/`.

## What to build

1. One component for each: `picker` (tools and skills), `reserves` (two times `route`), `notes`, `versions`, `bench`. Each is a window of the harness modal, opened by a button of its row in the page; the row says what is chosen now.
2. Save and Cancel store the whole window in one `PATCH`. Escape, mask and the close button ask when something changed (`presentModalConfirm` of the library); Cancel does not ask. The focus goes back to the button.
3. `picker`: a long list with search and ticks, in `ngx-decaf-harness-settings-rows`; a name that no longer exists stays, marked, and can be taken out.
4. `reserves`: the order is the order they are tried. "If the model fails: None" when both are empty: who makes the agent decides.
5. `versions`: the difference with the inline text diff of the core. Check that its inputs take two texts that are no file; if not, two blocks of text side by side, and flag it.
6. `bench`: the draft on the screen (a save on its way ends first), the provider and the model that answered, tokens, cost; the warning of the cost before.

## Frontend prompt

### Slots

- ANALOG: the window that creates and edits a command, `plugins/commands/src/ui/components/form/form.component.html` (modal, title, renderer, footer with Delete at the left and Cancel and Save at the right).
- FACTS: `ngx-decaf-harness-modal` has `open` (two ways), `title`, `closeOnEscape` and the footer slot `dcfModalFooter`; the diff is `plugins/core/src/ui/components/artifact-diff` (`previousStart`, `currentStart`, `showHeader`); long lists are `plugins/core/src/ui/components/settings/rows`.
- SKILLS: the list at the top of this prompt.
- BROWSER: not opened by you. Say plainly that the page was not seen, and list the addresses and the states the owner must look at.
- GATES: scoped specs with `npm run test:frontend -- <globs>`, the structure tests, the `Build` line of `checks.md`. Not yours: a development server, Storybook, the integration suite beyond the files named here.

### Frontend rules (mandatory)

1. **Read first**: each skill by its path when the Skill tool does not know it. Repository skills, the analog and the kit win over any taste.
2. **Reference Map before the first edit**, in your report: target, analog, kit parts, tokens, rules, gaps, each as `file:line` of a file you opened in this run.
3. **Copy the analog**: its structure, parts, spacing and class conventions. What it does not cover is a flagged decision, never a silent choice.
4. **Kit first.** Search `plugins/core/src/ui`, the other plugins and the library before writing a part. A part you need that does not exist and that the plan does not name: flag it.
5. **Tokens only**, in `theme.ts` or in the template; the dark pair in the same class; no style attribute, no colour literal.
6. **Labels never wrap** on tabs and buttons; at narrow widths the layout stacks.
7. **WCAG 2.2 AA**: semantic elements, one accessible name for each row (with the name of the agent), visible focus that lands somewhere sensible after an action, contrast 4.5:1 with faded text included, targets of 24 px, the whole screen by keyboard, reduced motion respected.
8. **States**: loading, empty, error and success in every view with data; what destroys asks first; an error says what happened and how to fix it, tied to its field.
9. **Texts** in `en` and `pt`, under `agents.*`; no raw value on the screen.
10. **Tests** render for real, never mock the hooks of the framework, and select by role, `data-testid` or data attribute. README and documentation comments travel with the change.
11. No decoration by reflex: no capitals with wide tracking, no gradient, no equal cards in a row.

In the report: Reference Map, deviations from the analog and why, the list of rules 7 and 8 as `verified` or `not checked`, and what the owner must look at.

## Working rules

- The owner refuses excess: no option, class or file the plan does not name. He also refuses a caller that goes around the owner of a decision: here `AgentProfileService.runtimeOf` is the only one that says what an agent is when it runs.
- Others work in the same tree. Part 3 of `src-ui-move` asks for the tree alone: while it runs, do not start, and if it starts while you work, finish the commit you are in and wait. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file with a change that is not yours (today `PARITY.md`, `src/backend/core/AGENTS.md`, `workdocs/ai/specs/STATE.md`, among others): do not edit it, since a commit by path takes the whole file. Write in the report the exact lines it needs, for the orchestrator to apply once that work is committed. When it is a code file you cannot do without, stop at it and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start (`ps`), and wait. Between commits run only what you touched.
- Never loosen a rule of a structure test nor add to its table of pending work. After each commit that touches a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- A failure that was there before you: prove it at your base in a copy made with `mktemp -d` outside the repository (never write through a link to `node_modules`), and say it. It is not yours to fix.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`. Services take trailing contextual arguments and `logCtx`. State only through the decaf persistence.
- Update the documentation comments of what you touch, and give each new public symbol its own. Update `PARITY.md` and the `AGENTS.md` of each folder whose rules change.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm`), opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`.
- The repository is public: no private name, token, path outside it, or name of a reference application in a committed file, and no recipe of a security fault: say what now holds, never how it was passed. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-4.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C54 to C60), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- plugins/agents/src/ui/components/{picker,reserves,notes,versions,bench}/
- plugins/agents/src/ui/components/pane/
- plugins/agents/src/ui/public-api.ts
- plugins/agents/src/ui/i18n/{en,pt}.json
- plugins/agents/{AGENTS.md,README.md}
- workdocs/ai/design/DESIGN.md
- PARITY.md
