# Implementer, slice 4: the rules of a team, and the defaults

> Delivered. This page is the record of what was asked then, and it is not run again. What holds today about the screens, the code to take and the numbers of the slices is in `plan.md` and `SCREENS.md`. Its form grows in slice 4B.

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** None: start from the tip of the branch you were given. It may run while slices 1, 2 and 3 run.

**Goal.** A person says, in the settings of the agents, who reviews, who approves, how many tasks run at once and how the work is delivered: for all teams, for one team, and for one place of a team.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`; `workdocs/ai/skills/harness-settings/SKILL.md` with its references and the library documents it names; `workdocs/ai/skills/decaf-angular/SKILL.md`, `workdocs/ai/skills/decaf-angular-renderer/SKILL.md` and `workdocs/ai/skills/decaf-angular-testing/SKILL.md`; `workdocs/ai/skills/harness-ui-components/SKILL.md`.
2. `src/backend/core/hierarchy/`: `models.ts`, `types.ts`, `AgentHierarchyService.ts` (`create` 281, `update` 393, `addNode` 511, `updateNode` 584, `resolve` 839, `view` 1180, `nodeView` 1203).
3. `harness-plugin-sdk/src/shared/agents.ts`: the table `AGENTS_SETTINGS_LIMITS` and what reads it.
4. `plugins/agents/src/shared/models/AgentsSettings.ts`, `plugins/agents/src/backend/settings.service.ts`, `plugins/agents/src/ui/handlers/settings.handler.ts`, `plugins/agents/src/ui/layout/AgentsLimitsModel.ts`.
5. `plugins/agents/src/ui/components/teams/pane.component.*` and `plugins/agents/src/ui/services/teams.service.ts`.

## Part 1: the team (door 6), `src/backend/core/hierarchy`

`AgentHierarchy` (all `@column("snake_case")`, none required):

```ts
  reviewerAgentId?: string;                          // "reviewer_agent_id"
  approveSubtasks?: "reviewer" | "person";           // "approve_subtasks"
  approveMain?: "person" | "reviewer";               // "approve_main"
  reviewRounds?: number;                             // "review_rounds", 0 to 5
  tasksAtOnce?: number;                              // "tasks_at_once", 1 to 12
  delivery?: "merge" | "pull-request";               // "delivery"
  rules?: string;                                    // "rules", up to 20,000 characters
```
`AgentHierarchyNode`: `reviewerAgentId?: string` (`"reviewer_agent_id"`), `onFailure?: "requester" | "person"` (`"on_failure"`).

The same names in `CreateAgentHierarchyRequest`, `UpdateAgentHierarchyRequest`, `AgentHierarchyView`, `UpdateAgentHierarchyNodeRequest`, `AddAgentHierarchyNodeRequest`, `AgentHierarchyNodeView`, `ResolvedAgentHierarchy` and `ResolvedAgentHierarchyNode`. `AgentHierarchyNodeInput` (the places given while a team is created) takes the two fields of the place, in the server and in `plugins/core/src/ui/api/types.ts`; `create` validates and stores them as `addNode` does. In an update, `null` clears a field and an absent one keeps it. Answered only when stored.

Validation, in the service: an unknown value, or a number out of its bounds → `HierarchyError` `400` with the name of the field. A reviewer must exist (`AgentProfileService.getStored`), else `400`. The reviewer of a place is never the agent of that place, else `400` "An agent cannot review its own work". A reviewer does not have to be in the tree. The reviewer of the **team** may be one of its agents: nothing is refused, and `reviewerOf` answers `undefined` for that agent alone when its place names no other, so its work goes to the person as in a team with no reviewer.

New, the one place that says what holds:

```ts
export interface TeamRules {
  teamId: string;
  leadAgentId: string;
  /** The one of the place, else of the team; never the agent itself. */
  reviewerOf(agentId: string): string | undefined;
  onFailureOf(agentId: string): "requester" | "person";
  approveSubtasks: "reviewer" | "person";
  approveMain: "person" | "reviewer";
  reviewRounds: number;
  tasksAtOnce: number;
  delivery: "merge" | "pull-request";
  rules: string;
  /** Agents under one, at any depth. */
  under(agentId: string): string[];
  /** The one above; absent for the lead. */
  above(agentId: string): string | undefined;
  /** Every agent of the team. */
  members(): string[];
  instructionsOf(agentId: string): string | undefined;
}
rulesOf(teamId: string, ...args): Promise<TeamRules>
configureTeamDefaults(defaults: { reviewRounds: number; tasksAtOnce: number }): void
```
`rulesOf` resolves the tree once with `resolve` and fills what is absent: `reviewRounds` and `tasksAtOnce` with the defaults of the settings (2 and 3 before anybody configures them), `approveSubtasks` with `reviewer`, `approveMain` with `person`, `delivery` with `merge`, `rules` with an empty text, and `onFailureOf` with `requester`.

## Part 2: the defaults, one settings row

**`harness-plugin-sdk/src/shared/agents.ts`**
- `AGENTS_SETTINGS_LIMITS` gains `tasksAtOnce: { min: 1, max: 12, fallback: 3 }`, `reviewRounds: { min: 0, max: 5, fallback: 2 }`, `stallMinutes: { min: 1, max: 240, fallback: 20 }`.
- New table beside it, for what is not a number:

```ts
export const AGENTS_SETTINGS_CHOICES = {
  worktrees: { kind: "switch", fallback: true },
  talk: { kind: "option", values: ["under", "team"], fallback: "under" },
  protectedBranches: { kind: "text", max: 500, fallback: "main, master" },
} as const;
export type AgentsSettingChoice = keyof typeof AGENTS_SETTINGS_CHOICES;
/** Values of the choices, as they are stored. */
export interface AgentsSettingsChoices { worktrees: boolean; talk: "under" | "team"; protectedBranches: string }
export function acceptsAgentChoice(field: AgentsSettingChoice, value: unknown): boolean;
export function effectiveAgentsChoices(stored?: Partial<AgentsSettingsChoices>): AgentsSettingsChoices;
```
- `AgentsSettingsValues`, `DEFAULT_AGENTS_SETTINGS` and `effectiveAgentsSettings` include the three. `src/shared/agents/limits.ts` and `plugins/agents/src/shared/settings.ts` give the new names out as they do with the others.

**`AgentsSettings`**: the six fields, `@required() @prop() @uielement("ngx-decaf-harness-settings-item", {...})`. The numbers copy `maxDepth` of the same file. The others copy `plugins/git/src/shared/models/GitSettings.ts`: `worktrees` as `autoIsolate` (line 88, `switcher: true`), `talk` as `autoBaseline` (line 98, `type: "select"`, `startEmpty: false`, `options`), `protectedBranches` as `worktreesPath` (line 119, `type: "text"`).
**`settings.service.ts`**, `update`: a field is known when it is in either table, and checked by its own function. `push` also calls `AgentHierarchyService.configureTeamDefaults` (service key `harness-agent-hierarchies`, by `tryService`, as the others).
**`settings.handler.ts`**, `save`: today every value becomes `Number(value)`. Convert by table: a number field with `Number`, a switch to `true` or `false` (the form may give `"true"`), the others as text.
**`AgentsLimitsModel.ts`**: a third card, `title: "agents.limits.tasks"`, fields `["worktrees", "tasksAtOnce", "reviewRounds", "talk", "stallMinutes", "protectedBranches"]`, `handler: AgentsSettingsHandler`, `row: 3`, in a new position `bottom` of `AgentsLimitsCardsModel`, whose decorator becomes `@uilayout("ngx-decaf-section", 1, 3, { gap: "medium" })`.

## Part 3: the form of the team

In `pane.component.html`, inside the section `hierarchy-team-details` (line 250), after the description, a block "How the team works"; inside the panel of the chosen place, after its instructions, two fields. Everything reuses what the file already has:

| Part, in order | Component | Copy from the same file |
| --- | --- | --- |
| Reviewer of the team: "Nobody" and every agent | `ngx-decaf-label` + `ngx-decaf-select` | `hierarchy-root` (line 267) |
| Who approves a subtask; who approves the main task; how the work is delivered | the same, three times | the same |
| Review rounds; tasks at once | `ngx-decaf-label` + `ngx-decaf-input` with `type="number"` | the number fields of the limits in this section |
| Rules for every agent of the team | `ngx-decaf-harness-text-editor` | `hierarchy-node-instructions-input` (line 222) |
| Place: reviewer of this agent; what happens after 3 failures | `ngx-decaf-label` + `ngx-decaf-select`, twice | `hierarchy-root` |
| Save, aligned to the right | the buttons that exist | `theme.saveRow`: if it is aligned to the left today, change it to `justify-end` |

The drafts, the "dirty" state and the save stay in `teams.service.ts`: `saveMetadata` and `saveNode` send the new fields. The guard for changes not saved covers them (`teamDirty`, `nodeDirty`). An empty number means "the default" and its placeholder is `agents.team.rules.default`. In the update, a field the person emptied (a number, the reviewer, the rules, the failure of a place) is sent as `null`, so that the stored value goes away; a field he did not change is not sent.

`plugins/core/src/ui/api/types.ts`: the fields in the views and requests of the hierarchies.

### Texts, `plugins/agents/src/ui/i18n`

| Key | en | pt |
| --- | --- | --- |
| `agents.limits.tasks` | Tasks of a team | Tarefas de uma equipe |
| `agents.settings.worktrees.label` | A folder for each task | Uma pasta para cada tarefa |
| `agents.settings.worktrees.help` | Each code task works in its own copy of the repository. The box of the message changes it for one request. | Cada tarefa de código trabalha na sua própria cópia do repositório. A caixa da mensagem muda isso para um pedido. |
| `agents.settings.tasksAtOnce.label` | Tasks at once | Tarefas ao mesmo tempo |
| `agents.settings.tasksAtOnce.help` | How many tasks of one request run at the same time. | Quantas tarefas de um pedido correm ao mesmo tempo. |
| `agents.settings.reviewRounds.label` | Review rounds | Rodadas de revisão |
| `agents.settings.reviewRounds.help` | How many times the reviewer may ask for changes before you decide. | Quantas vezes o revisor pode pedir mudanças antes de você decidir. |
| `agents.settings.talk.label` | Who an agent may talk to | Com quem um agente pode falar |
| `agents.settings.talk.help` | An agent may always answer who gave it the work. | Um agente pode sempre responder a quem lhe deu o trabalho. |
| `agents.settings.talk.options.under` | Only the agents under it | Só os agentes abaixo dele |
| `agents.settings.talk.options.team` | Anyone of its team | Qualquer um da equipe |
| `agents.settings.stallMinutes.label` | Minutes without activity | Minutos sem atividade |
| `agents.settings.stallMinutes.help` | After this time a task that shows no activity is stopped and tried again. | Depois deste tempo, uma tarefa sem atividade é parada e tentada de novo. |
| `agents.settings.protectedBranches.label` | Protected branches | Branches protegidas |
| `agents.settings.protectedBranches.help` | Only you approve a merge into them. Separate the names with commas. | Só você aprova um merge nelas. Separe os nomes com vírgulas. |
| `agents.team.rules.title` | How the team works | Como a equipe trabalha |
| `agents.team.rules.reviewer` | Reviewer | Revisor |
| `agents.team.rules.nobody` | Nobody | Ninguém |
| `agents.team.rules.approveSubtasks` | Who approves a subtask | Quem aprova uma subtarefa |
| `agents.team.rules.approveMain` | Who approves the main task | Quem aprova a tarefa principal |
| `agents.team.rules.byReviewer` | The reviewer | O revisor |
| `agents.team.rules.byPerson` | You | Você |
| `agents.team.rules.delivery` | How the work is delivered | Como o trabalho é entregue |
| `agents.team.rules.merge` | Merge into the base branch | Merge na branch base |
| `agents.team.rules.pullRequest` | Open a pull request | Abrir um pull request |
| `agents.team.rules.rounds` | Review rounds | Rodadas de revisão |
| `agents.team.rules.atOnce` | Tasks at once | Tarefas ao mesmo tempo |
| `agents.team.rules.default` | Default: {n} | Padrão: {n} |
| `agents.team.rules.text` | Rules for every agent of the team | Regras para todos os agentes da equipe |
| `agents.team.place.reviewer` | Reviewer of this agent | Revisor deste agente |
| `agents.team.place.asTeam` | As the team | Como a equipe |
| `agents.team.place.onFailure` | After 3 failures, tell | Depois de 3 falhas, avisar |
| `agents.team.place.requester` | Who gave the work | Quem deu o trabalho |
| `agents.team.place.person` | Me | Eu |

The keys `agents.settings.*` go beside `maxDepth` (line 132 of `en.json`).

## Tests first

`tests/integration/core/studio/hierarchy.test.ts` (add): "keeps the rules of a team and of a place"; "null clears, absent keeps"; "refuses a reviewer that does not exist and one that reviews itself"; "a team of before reads with the defaults"; "the rules of a place win over the ones of the team"; "under and above follow the tree with three levels"; "a team created with its places keeps their reviewer and failure"; "a reviewer of the team that is one of its agents has no reviewer for its own work".
`tests/integration/server/agents-plugin.test.ts` (add): "the settings answer the new fields with their defaults"; "a switch, an option and a text are stored, and a wrong one is refused with its name"; "the new defaults reach the teams with no restart".
`plugins/agents/src/ui/components/teams/pane.component.spec.ts` (add): "saves the rules of the team in one request"; "asks before leaving with a rule not saved"; "saves the reviewer of a place"; "a number emptied is sent as null".
`plugins/agents/src/ui/layout/AgentsLayoutModel.spec.ts` (add): "draws the card of the tasks with its six fields". The handler: `plugins/agents/src/ui/handlers/settings.handler.spec.ts` (new): "sends a switch as true or false and a number as a number".

## Checks

```bash
npm run build:plugins   # the SDK and the agents plugin changed
npx vitest run tests/integration/core/studio/hierarchy.test.ts tests/integration/server/agents-plugin.test.ts tests/integration/core/studio/agentic-run.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/settings-number-required.test.ts tests/unit/structure/settings-manifests.test.ts tests/unit/structure/own-texts.test.ts   # all pass
grep -nE '<(input|select|textarea|button)[ >]' plugins/agents/src/ui/components/teams/pane.component.html   # prints nothing and exits 1; exit 0 is a failure
```

## Documentation in the same change

`plugins/agents/README.md` and `plugins/agents/AGENTS.md`; README of `components/teams`; door 6 to `STATE.md`; `PARITY.md`. Do **not** change the root `AGENTS.md` nor `src/backend/core/AGENTS.md`: other slices write them at the same time. Write in the report the exact line for the `hierarchy/` entry of `src/backend/core/AGENTS.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A second settings model, or a settings page of the board plugin.
- Fields of review or approval on the agent itself.
- Using the rules to start, review or approve anything: slices 5, 10 and 11.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-4.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
