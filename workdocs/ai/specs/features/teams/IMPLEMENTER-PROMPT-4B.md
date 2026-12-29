# Implementer, slice 4B: phases, criteria, instructions and times of a team

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 4 is merged in your base, and so is `refactoring`: `test -f tests/unit/structure/modal-footer.test.ts` succeeds. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person writes, in the settings of the agents, how the lead, who works and who reviews have to behave, and restores the default when he wants; and, for each team, the phases of its work with their skills, the criteria of its review, a review with no limit, and how often its lead looks at the progress. Nothing uses them yet: slices 5, 10 and 13B do.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S4B.
2. `harness-plugin-sdk/src/shared/agents.ts`: `AGENTS_SETTINGS_LIMITS`, `AGENTS_SETTINGS_CHOICES`, `acceptsAgentChoice`, `effectiveAgentsChoices`, `DEFAULT_AGENTS_SETTINGS`. `src/shared/agents/limits.ts` and `plugins/agents/src/shared/settings.ts` give the names out again.
3. `src/backend/core/hierarchy/`: `models.ts`; `types.ts`; `AgentHierarchyService.ts`, `parseTeamRules` (1070), `updateTeamRules` (1117), `rulesOf` (1013), and the two views near lines 1537 and 1563.
4. `src/backend/core/studio/AgentProfileService.ts`, `teamsOf` (1097) and `remove` (1130).
5. `plugins/agents/src/`: `shared/models/AgentsSettings.ts`, `backend/settings.service.ts` (`update`, `push`), `ui/handlers/settings.handler.ts`, `ui/layout/AgentsLimitsModel.ts`, `ui/layout/AgentsTabsLayoutModel.ts`, `ui/components/teams/pane.component.*`, `ui/services/teams.service.ts`, `ui/services/agents.service.ts` (`skills` 140, `loadSkills` 545).
6. `plugins/core/src/ui/components/settings/item/` (component, html, README) and `settings/form/form.component.ts`, `commitText`.
7. `workdocs/ai/reports/settings-standard/MOULD.md`, sections 1 and 3.

## Part 1: what both sides share, `harness-plugin-sdk/src/shared/agents.ts`

```ts
/** Phases of the work of a team, in the order they are told. */
export const TEAM_PHASES = ["interview", "plan", "research", "execute", "verify", "repair", "review"] as const;
export type TeamPhaseName = (typeof TEAM_PHASES)[number];
/** What a team adds to one phase. */
export interface TeamPhase { instructions?: string; skills?: string[] }
export type TeamPhases = Partial<Record<TeamPhaseName, TeamPhase>>;
/** Position of an agent in the work: `middle` is on a task and over others. */
export type TeamPosition = "lead" | "middle" | "worker" | "reviewer";
/** The phases each position hears. The program runs none of them as a step. */
export const TEAM_ROLE_PHASES: Record<TeamPosition, readonly TeamPhaseName[]> = {
  lead: ["interview", "plan", "research"],
  middle: ["plan", "research", "execute", "verify", "repair"],
  worker: ["execute", "verify", "repair"],
  reviewer: ["review"],
};
```
- `AGENTS_SETTINGS_LIMITS` gains `checkMinutes: { min: 1, max: 60, fallback: 5 }`, right before `stallMinutes`.
- `AGENTS_SETTINGS_CHOICES` gains three entries of a new kind: `leadInstructions`, `workerInstructions`, `reviewerInstructions`: `{ kind: "template", max: 20_000, fallback: <the text below> }`. `AgentsSettingsChoices` gains the three as `string`.
- `acceptsAgentChoice`: a template is a text of at most `max` characters. `effectiveAgentsChoices`: a stored template that is absent or blank gives its `fallback`.
- New `storedAgentsChoice(field: AgentsSettingChoice, value: unknown): unknown`: for a template, a blank text, or one equal to the `fallback` after `trim()` of both, gives `""`; every other value is given back as it is.
- `DEFAULT_AGENTS_SETTINGS` has the new fields, with the fallbacks.

The three texts, literal, in the constants `DEFAULT_LEAD_INSTRUCTIONS`, `DEFAULT_WORKER_INSTRUCTIONS` and `DEFAULT_REVIEWER_INSTRUCTIONS` (one line for each `\n`):

```
You lead the team "{team}". The person talks to you.
- Understand the request before you divide it. When the goal, or how to know that it is done, is not clear, ask the person.
- Look at the repository only as much as you need to divide the work.
- Give each task its goal, its limits, how it will be verified, and what it must not touch. Two tasks at the same time never change the same files.
- When you tell the person what was done, say how it was verified and what is left.
```
```
You work on the task "{title}".
- Read the code and its tests before you change anything. Keep the change to what the task asks.
- Verify the work yourself, and say how in your report.
- When a decision is missing, ask it. Do not guess.
```
```
You review the work of another agent.
- Judge the change against each criterion, and look for what breaks what already worked.
- Write each finding with the file and the line, what goes wrong and how to see it.
- Do not ask for taste.
```
Names in braces that hold: `{team}`, `{title}`, `{workspace}`, `{baseBranch}`. Any other stays as it is written.

## Part 2: the team, `src/backend/core/hierarchy`

`AgentHierarchy` gains, none required:
```ts
  @column("review_criteria")
  reviewCriteria?: string;
  /** The review has no limit of rounds; it wins over `reviewRounds`. */
  @column("unlimited_review")
  unlimitedReview?: boolean;
  @prop()
  phases?: TeamPhases;
  /** Minutes between two checks of the lead; absent is off. */
  @column("lead_check_minutes")
  leadCheckMinutes?: number;
```
The same names in `CreateAgentHierarchyRequest`, `UpdateAgentHierarchyRequest` (each also `| null`, which clears), `AgentHierarchyView` and `ResolvedAgentHierarchy`, and in the types of `plugins/core/src/ui/api/types.ts`. Answered only when stored.

Checks, in the service, each a `HierarchyError` `400` that names the field: `reviewCriteria` up to 20,000 characters; `unlimitedReview` is `true` or `false`, and `false` is stored as absent; `leadCheckMinutes` a whole number from 5 to 240; `phases` by the new function `parsePhases(value, "phases")`: a plain object; each name of `TEAM_PHASES`, else `phases.<name>`; only the keys `instructions` (up to 20,000 characters) and `skills` (at most 20, each `/^[a-z0-9]+(-[a-z0-9]+)*$/`, repeated ones once), else `phases.<name>.<key>`; texts trimmed; a phase with neither goes away; no phase left is stored as absent. In a PATCH `phases` is the whole object, never one phase.

`TeamRules` gains:
```ts
  /** `Infinity` when the review has no limit. */
  reviewRounds: number;
  reviewCriteria: string;
  leadCheckMinutes?: number;
  /** `lead` for the main agent; `middle` with agents under it; else `worker`. */
  positionOf(agentId: string): "lead" | "middle" | "worker";
  /** The phases of a position that say something, in the order of `TEAM_ROLE_PHASES`. */
  phasesOf(position: TeamPosition): { name: TeamPhaseName; instructions?: string; skills: string[] }[];
```
`reviewRounds` in `rulesOf`: `resolved.unlimitedReview ? Number.POSITIVE_INFINITY : resolved.reviewRounds ?? defaults.reviewRounds`. An agent that is not in the tree is a `worker`.

**`AgentProfileService.teamsOf`**: a team is in use also when `view.reviewerAgentId === id`, or a node has `reviewerAgentId === id`. The message of `remove` does not change.

## Part 3: the settings row

- `AgentsSettings`: `checkMinutes`, copied from `stallMinutes`. The three instructions, **without** `@required()`: `@prop() @uielement("ngx-decaf-harness-settings-item", { label, helperText, type: "textarea", rows: 8, maxlength: 20000, restoreValue: DEFAULT_LEAD_INSTRUCTIONS })`, and the same with the other two texts.
- `settings.service.ts`, `update`: each accepted choice goes through `storedAgentsChoice` before it is stored; `choiceRule` of a template says `must be a text of at most 20000 characters`. `push` does not change: the instructions, `checkMinutes` and `stallMinutes` reach the flow in slice 5, which gives it a `configure`.
- `settings.handler.ts`: a template goes as text, as the kind `text` does. Nothing else changes.
- `AgentsLimitsModel.ts`: `TASKS_FIELDS` is `["worktrees", "tasksAtOnce", "reviewRounds", "talk", "checkMinutes", "stallMinutes", "protectedBranches"]`.

**`ngx-decaf-harness-settings-item`** gains one input: `readonly restoreValue = input<string | undefined>();`. With it, under the field and inside the column of the control, a row `flex justify-end` with `<ngx-decaf-button type="button" fill="outline" size="small" data-testid="settings-item-restore" [disabled]="atDefault()" (clickEvent)="restore()">` and the text `settings.item.restore`. `atDefault()` compares the present value of `formControl()` with it, after `trim()`, and follows `valueChanges`. `restore()` sets the control and then dispatches `new Event("change", { bubbles: true })` on the native field, which is how `commitText` of the form knows that a value is ready. It is off while the plugin of the page is off, as the field is.

**New tab.** `plugins/agents/src/ui/layout/AgentsInstructionsModel.ts`: copy `AgentsLimitsModel.ts` with the names `AgentsInstructionsHeadingModel`, `AgentsInstructionsCardsModel` and `AgentsInstructionsModel`, the title `agents.tabs.instructions`, and **one** card in `main` (`title: "agents.instructions.card"`, `fields: ["leadInstructions", "workerInstructions", "reviewerInstructions"]`, the same handler, `row: 1`; `@uilayout("ngx-decaf-section", 1, 1, { gap: "medium" })`). `AgentsTabsLayoutModel`: the tab goes after "team" and before "limits". Export it in `public-api.ts` as its neighbour.

## Part 4: the form of the team

Everything is in `pane.component.html`, inside the section `hierarchy-team-details`, after the editor `hierarchy-team-rules-input` and before the two limits of the tree, with the slots `theme.fields`, `theme.field` and `theme.help` that the file has. No new component.

`teams.service.ts` gains the drafts `reviewCriteria = signal("")`, `unlimitedReview = signal(false)`, `leadCheckMinutes = signal<number | "">("")`, `phases = signal<TeamPhases>({})` and `phase = signal<TeamPhaseName>("interview")` (which one is on screen: never sent, and no change to save). `fillForm`, `teamDirty` and `saveMetadata` take them as they take `rules`: only what changed is sent; `""`, `false` and `{}` go as `null`. Two phases are equal when their instructions are equal after `trim()` and their skills are the same names in any order. Choosing another phase loses nothing: the draft holds the seven.
While `unlimitedReview` is on, the field `hierarchy-review-rounds` is `[disabled]` and keeps its number.
`ensureLoaded` also calls `agentsOwner.loadSkills()`. The options of the skills are the catalogue and, after it, each chosen name that is not there.

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/studio-agents.png` and `mockups/studio-agents.html`: the editor of one thing, with its groups, and the group "Handoff rules" (who reviews, who approves, what happens on failure). The team is in no image, and this is the closest. The page, the list at the left and the title line are delivered and stay.

| Part, in order | Component | Exact props | Slot | Text | Example in the repository |
| --- | --- | --- | --- | --- | --- |
| review with no limit | `ngx-decaf-label` + `ngx-decaf-checkbox` | `[switcher]="true"`, `[checked]`, `data-testid="hierarchy-unlimited-review"` | `theme.field`, right after the field of the rounds | `agents.team.rules.unlimited` | `plugins/agents/src/ui/components/pane/pane.component.html:248` |
| check of the lead | `ngx-decaf-label` + `ngx-decaf-select` | options `""`, `5`, `10`, `15`, `30`, `60`, and the stored number when it is another; `[disableClear]="true"`, `data-testid="hierarchy-lead-check"` | `theme.field`, after "Tasks at once"; help under it | `agents.team.rules.leadCheck`, `leadCheckHelp`, `leadCheckOff`, `leadCheckEvery` | `pane.component.html`, `hierarchy-delivery` |
| criteria of the review | `ngx-decaf-harness-text-editor` | `testId="hierarchy-review-criteria"`, `language="markdown"`, `height="xs"`, `[documentId]` ends in `:criteria`, `[help]` | `theme.field + ' mt-4'` | `agents.team.rules.criteria`, `criteriaHelp` | `pane.component.html`, `hierarchy-team-rules-input` |
| heading "Phases" and its line | `h3` and `p`, as the heading "How the team works" | `data-testid="hierarchy-phases-title"` | `theme.sectionHeading + ' mt-4'`, `theme.help` | `agents.team.phases.title`, `about` | the same file, `hierarchy-team-rules-title` |
| which phase | `ngx-decaf-label` + `ngx-decaf-select` | the seven, in the order of `TEAM_PHASES`; one that has something shows `agents.team.phases.filled`; `data-testid="hierarchy-phase"`; under it, `theme.help`: who hears it | `theme.field` | `agents.team.phases.name.*`, `agents.team.phases.who.*` | `hierarchy-delivery` |
| instructions of the phase | `ngx-decaf-harness-text-editor` | `testId="hierarchy-phase-instructions"`, `height="xs"`, `[documentId]` ends in `:phase:` and its name | `theme.field + ' mt-4'` | `agents.team.phases.instructions` | `hierarchy-team-rules-input` |
| skills of the phase | `ngx-decaf-label` + `ngx-decaf-multi-select` | `[options]`, `[(selected)]`, `[translatable]="false"`, `data-testid="hierarchy-phase-skills"` | `theme.field + ' mt-4'`; help under it | `agents.team.phases.skills`, `skillsHelp` | library `DcfMultiSelectComponent`; no screen uses it yet |
| Save | the button that exists, last | `hierarchy-save` | `theme.saveRow` | - | the same file |
| tab "Instructions": title, one card, three rows | `ngx-decaf-card-title`, `ngx-decaf-harness-settings-group`, `ngx-decaf-harness-settings-item` with `restoreValue` | part 3 | - | below | `plugins/agents/src/ui/layout/AgentsLimitsModel.ts` |

States: loading, failure with Retry and "plugin off" are the ones that the pane and the card of the settings already draw. A catalogue of skills that could not be read is an empty list with the chosen names in it. A `400` shows in the alert of the pane, with the name of the field.

### Texts, `plugins/agents/src/ui/i18n`

| Key | en | pt |
| --- | --- | --- |
| `agents.tabs.instructions` | Instructions | Instruções |
| `agents.instructions.card` | How each one behaves | Como cada um se comporta |
| `agents.settings.leadInstructions.label` | The lead | O líder |
| `agents.settings.leadInstructions.help` | Who divides the work. The program always adds after it: what the lead may not do, when it rests and when it is woken, its agents, the phases, the rules of the team and the protected branches. | Quem divide o trabalho. O programa sempre acrescenta depois: o que o líder não pode fazer, quando descansa e quando é acordado, os seus agentes, as fases, as regras da equipe e as branches protegidas. |
| `agents.settings.workerInstructions.label` | Who works | Quem trabalha |
| `agents.settings.workerInstructions.help` | An agent on a task. The program always adds after it: to do only its task, not to touch branches, how to end the report, the phases, the rules of the team and the protected branches. | Um agente numa tarefa. O programa sempre acrescenta depois: fazer só a sua tarefa, não mexer em branches, como terminar o relatório, as fases, as regras da equipe e as branches protegidas. |
| `agents.settings.reviewerInstructions.label` | Who reviews | Quem revisa |
| `agents.settings.reviewerInstructions.help` | The program always adds after it: that it only reads, the criteria, the change and how to write the verdict. | O programa sempre acrescenta depois: que só lê, os critérios, a mudança e como escrever o veredito. |
| `agents.settings.checkMinutes.label` | Minutes between two checks | Minutos entre duas verificações |
| `agents.settings.checkMinutes.help` | How often the program looks at the running tasks and says on the card which one is silent. It stops nothing and costs no tokens. | De quanto em quanto tempo o programa olha as tarefas em curso e diz no cartão qual está parada. Não para nada e não gasta tokens. |
| `agents.team.rules.unlimited` | No limit of rounds | Sem limite de rodadas |
| `agents.team.rules.leadCheck` | The lead looks at the progress | O líder olha o andamento |
| `agents.team.rules.leadCheckHelp` | It is woken only when an agent left a new note. Each time costs a turn of the lead. | Só é acordado quando um agente deixou uma nota nova. Cada vez gasta um turno do líder. |
| `agents.team.rules.leadCheckOff` | Only when the work ends or needs it | Só quando o trabalho termina ou precisa dele |
| `agents.team.rules.leadCheckEvery` | Every {n} minutes | A cada {n} minutos |
| `agents.team.rules.criteria` | Criteria of the review | Critérios da revisão |
| `agents.team.rules.criteriaHelp` | The reviewer reads them after the criteria of each task. | O revisor lê depois dos critérios de cada tarefa. |
| `agents.team.phases.title` | Phases | Fases |
| `agents.team.phases.about` | What you add here is told to who does that part. They are instructions, not steps that the program runs. | O que você acrescenta aqui é dito a quem faz aquela parte. São instruções, não passos que o programa executa. |
| `agents.team.phases.choose` | Phase | Fase |
| `agents.team.phases.filled` | {name} (has instructions) | {name} (tem instruções) |
| `agents.team.phases.name.interview` | Interview | Entrevista |
| `agents.team.phases.name.plan` | Plan | Planejamento |
| `agents.team.phases.name.research` | Research | Pesquisa |
| `agents.team.phases.name.execute` | Execute | Execução |
| `agents.team.phases.name.verify` | Verify | Verificação |
| `agents.team.phases.name.repair` | Repair | Correção |
| `agents.team.phases.name.review` | Review | Revisão |
| `agents.team.phases.who.lead` | Heard by the lead. | Quem ouve: o líder. |
| `agents.team.phases.who.divides` | Heard by the lead and by each agent with others under it. | Quem ouve: o líder e cada agente com outros abaixo dele. |
| `agents.team.phases.who.works` | Heard by every agent on a task. | Quem ouve: todo agente numa tarefa. |
| `agents.team.phases.who.reviews` | Heard by the reviewer. | Quem ouve: o revisor. |
| `agents.team.phases.instructions` | Instructions of this phase | Instruções desta fase |
| `agents.team.phases.skills` | Skills of this phase | Skills desta fase |
| `agents.team.phases.skillsHelp` | These agents may load them in the work of the team, also when their own list does not have them. | Estes agentes podem carregá-las no trabalho da equipe, mesmo que a lista deles não as tenha. |

`who`: `interview` → `lead`; `plan`, `research` → `divides`; `execute`, `verify`, `repair` → `works`; `review` → `reviews`.
`agents.settings.protectedBranches.help` becomes: en "Only you approve a merge into them. Separate the names with commas; * stands for any text.", pt "Só você aprova um merge nelas. Separe os nomes com vírgulas; * vale por qualquer texto."
`settings.item.restore`, in `src/frontend/src/assets/i18n`, beside `settings.retry`: en "Restore default", pt "Restaurar padrão".

## Part 5: one slip of slice 3

`src/backend/core/task/TaskFlowService.ts`, `next()`, line 1126: the call is `this.runStart(entry.taskId, { by: "program" }, entry.holder, false, ...args)`, and `runStart` (498) is `(taskId, order, preclaimed, ...args)`. The `false` goes in front of the contextual arguments, and every reading and write of a task that the program starts receives it. Take the `false` out. Nothing else of that file changes here.

## Decisions already taken

- The instructions are one text for all teams. What changes from team to team is in its rules, its phases and its criteria.
- The phases are told, never run: no status, no column and no step comes from them.
- `null` in a PATCH clears. So "no limit" is a field of its own.

## Tests first

`tests/integration/core/studio/hierarchy.test.ts` (add): "keeps the phases of a team, and refuses a wrong one by its name"; "no limit of rounds is a choice, and absent is the default"; "each position has its phases"; "an agent that reviews a team is not deleted" (reviewer of the team outside the tree, and reviewer of a place); "the new fields are the same after the store is opened again" (file adapter, as `tests/integration/core/task/task-files.test.ts`).
`tests/integration/server/agents-plugin.test.ts` (add): "the instructions answer their default, and restoring it stores nothing" (read the stored row too); "the two times are two settings"; "a text above the limit is refused with its name".
`tests/unit/shared/agents/choices.test.ts` (new): table of `storedAgentsChoice` and `effectiveAgentsChoices` for a template: absent, blank, the default with spaces at the end, another text.
`tests/integration/core/task/task-flow.test.ts` (add): "a task the program starts gets the contextual arguments as they came": spy `get` and `settle` of the task service, let a need end so that `next()` starts the task that waited, and no call has `false` among its arguments. It fails before the correction.
`plugins/core/src/ui/components/settings/item/item.component.spec.ts` (add): "restores the default and saves it once"; "the button is off at the default"; "with no default there is no button".
`plugins/agents/src/ui/components/teams/pane.component.spec.ts` (add): "draws the parts of its map in order"; "changing the phase loses nothing, and one save sends the seven"; "a skill that is gone stays chosen and can be taken out"; "no limit turns the number off".
`plugins/agents/src/ui/layout/AgentsLayoutModel.spec.ts` (add): "the tab of the instructions draws one card with three texts, each with its default".

## Checks

```bash
npm run build:plugins   # the SDK and the agents plugin changed
npx vitest run tests/unit/shared/agents tests/integration/core/studio/hierarchy.test.ts tests/integration/server/agents-plugin.test.ts tests/integration/core/studio/agentic-run.test.ts tests/integration/core/task/task-flow.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/components/settings/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass but `modal-footer.test.ts`, which names only new-task.component.html until slice 4C
grep -nE '<(input|select|textarea|button)[ >]' plugins/agents/src/ui/components/teams/pane.component.html   # prints nothing
```

## Documentation in the same change

README of `components/teams` and of the settings item (the new input); `plugins/agents/README.md` and `AGENTS.md`; `workdocs/ai/skills/harness-settings/SKILL.md`, one line about `restoreValue`; door 6 of `STATE.md` gains the new fields; `PARITY.md`. Do not change the root `AGENTS.md` nor `src/backend/core/AGENTS.md` when slice 4C or 5 is at work: put their lines in the report.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A window, a page or a component for the phases or for the instructions.
- Using any of these fields to start, review or wake: slices 5, 10 and 13B.
- A second settings model, or a copy of the default texts in the browser: both sides read the constants of the SDK.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S4B), or a block it marks as of a third party. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-4B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
