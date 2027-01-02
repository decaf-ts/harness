# Files over 1500 lines are split

**Approved**: 2027-01-01 - user: "O plano está aprovado aí da spec antecipadamente."

## Problem

43 files are over the limit of 1500 lines and are only tolerated by the list `LONG_FILES` of `eslint.max-lines.js`, which may only shrink. Whoever reads or changes one of them, person or agent, has to load thousands of lines for a change of a few. The largest has 17,861. No other evidence was given.

When this ships, nine of them are out of the list and nothing behaves differently for a user.

**Before starting** (not part of this work): the login migration and the model change of another session are in `master`, and the owner has tested `decaf-dialog-swap`. All counts below were measured on commit `c5d4fac16` and have to be measured again.

## Shape

It reuses the code as it is: declarations move between files, with no change to a body, a name or a signature. The only edits are `export` on a helper another file now needs, and imports. No rule changes; the present tests reach all of them.

1. a long file (exists) is cut by subject -> `constants.ts`, `types.ts`, `interfaces.ts` and one file for each subject (door 1)
2. each importer (exists) - takes each name from the file that holds it
3. the present public entry (exists) - exports the same names as before, and no helper
4. `eslint.max-lines.js` (exists) - loses the line of that file, in the same commit

```mermaid
flowchart LR
    F[Long file] -- 1. cut by subject --> N[Files of one subject]
    N -- 2. direct imports --> I[Importers]
    N -- 3. same public names --> E[Public entry]
    F -- 4. out of the list --> L[eslint.max-lines.js]
```

**Rules of every split**

- A type alias goes to `types.ts`, an interface to `interfaces.ts`, a constant to `constants.ts`. The two `types.ts` files of this round hold only types and are still over the limit as one file, so they are cut by domain.
- No new `index.ts`, and no file left only to export again. A main class keeps its file and path.
- An existing entry that has `export *` must not show a helper that became `export`: it lists the public files, or the public names.
- State of a module (`let`, a `Map`) stays in one file with the only code that writes it.
- Types cross files with `import type`. No new import cycle at run time.
- One commit for each file. A lot is three files; a lot starts when the previous one is reviewed.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none |
| stored data | nothing to migrate |
| readers | importers, tests that hold a file path, documents that name a file |

Data: none - code only

### Lot 1

**`src/shared/session/projections.ts`** (1529 lines, 17 importers) becomes `src/shared/session/projections/`:

| File | Holds | Lines, about |
| --- | --- | --- |
| `constants.ts` | `CHARS_PER_TOKEN`, `BLOCK_OVERHEAD`, `ROLE_OVERHEAD`, `DEFAULT_CONTEXT_WINDOW` | 10 |
| `types.ts` / `interfaces.ts` | the 4 aliases / the token, pressure, statistics, turn and command interfaces | 10 / 195 |
| `helpers.ts` | `toFiniteNumber`, `toPositiveInteger`, `asUsage`; private today, used by three files; **not exported** by `src/shared/index.ts` | 32 |
| `tokens.ts` | `MODEL_CONTEXT_WINDOWS`, usage, estimates, context window, `SessionProjectionFold`, `projectSessionEvents`, `eventTurnId` | 445 |
| `stats.ts` | `SessionStatsFold`, `projectSessionStats`, `rebuildSessionProjections` | 260 |
| `turns.ts` | `projectSessionTurns`, `formatTurnDuration` and their helpers | 450 |
| `commands.ts` | `projectSessionCommands` | 90 |

`src/shared/index.ts` exports each file but `helpers.ts`; `MutableTurn`, `MutableSessionCommand`, `UsageSample` and `AnchoredUsage` are private and stay beside their only user. The second line of that index, which names two functions again, goes. `helpers.ts` is an addition to the tree already discussed: without it, two private functions become public.

**`src/backend/core/task/checks/TaskChecksService.ts`** (1556, 16 importers): the class stays (1270 and its imports); `constants.ts` (8 constants), `types.ts` (`ChecksSource`), `interfaces.ts` (6) and `helpers.ts` (11 functions, from `messageOf` to `runView`) beside it in `checks/`.

**`src/backend/core/session/SessionQueryService.ts`** (1554, 5 importers): the class stays (720); a folder `session/query/` takes `constants.ts`, `types.ts` (3), `interfaces.ts` (16), `SessionSearchIndex.ts` (with `tokenize` and `countTokenHits`) and `helpers.ts` (text, filter and record functions, 430).

### Lot 2

**`plugins/gen-ui/src/ui/helpers/types.ts`** (2037, 38 importers) becomes `helpers/types/`. All are types, so the references in circles through `GenuiNode` cost nothing at run time.

| File | Holds | Lines, about |
| --- | --- | --- |
| `constants.ts`, `spec.ts` | `WHEN_OPS`; conditions, layout hints, computed values, `GenuiSpec` | 30, 115 |
| `content.ts` | text, entity, link, image, audio, video, badge, hero, icon, callout, code, copy | 310 |
| `inputs.ts` | editor, button, input, select, date, choices, radio, switch, slider, quiz | 335 |
| `layout.ts` | blocks, row, column, grid, card, tabs, steps, accordion, carousel, compare | 325 |
| `data.ts` | table, chart, plot, progress, key and value, timeline, file tree | 325 |
| `diagrams.ts`, `schedule.ts`, `social.ts` | diagrams, maps and 3D; schedule and gantt; posts | 265, 155, 100 |
| `node.ts` | the union `GenuiNode` | 78 |

`plugins/gen-ui/src/ui/public-api.ts` exports each file.

**`plugins/core/src/ui/api/types.ts`** (3218, 16 importers) becomes `api/types/`, by domain, with no cycle between them: `tasks.ts` (670), `workflows.ts` (560), `board.ts` (435), `workspaces.ts` (340), `hierarchy.ts` (245), `agentic.ts` (195), `bindings.ts` (150), `budgets.ts` (145), `checks.ts` (140), `projects.ts` (110), `orchestration.ts` (70), `commands.ts` (50), and `constants.ts` for `TASK_STATUSES`, `TASK_PRIORITIES`, `BLOCK_KINDS` and `BLOCK_PALETTE`. What it exports again from other packages goes to the domain file. `plugins/core/src/ui/common.ts` already names each export: only its `from` changes.

**`src/backend/core/llm/LlmService.ts`** (2182, 84 importers): `BaseLlmService` and `isLlmService` stay (505). Beside it in `llm/`:

| File | Holds | Lines, about |
| --- | --- | --- |
| `constants.ts`, `types.ts`, `interfaces.ts` | channel, addresses, time limits; 6 aliases; requests, answers, client | 50, 75, 330 |
| `config.ts` | `LlmEnvironment` and how a configuration is found and resolved | 175 |
| `messages.ts` | how messages become a request, `buildOpenAiRequestBody` | 275 |
| `stream.ts` | how a stream is read, with its private state | 365 |
| `helpers.ts` | `ownEntry`, `compact` | 18 |
| `ChatCompletionsClient.ts`, `MockLlmClient.ts` | one class each | 155, 210 |

`public.ts` (`@decaf-ts/harness/llm`) keeps its names; only its `from` changes. `LlmEnvironment` stays one object in one file.

### Lot 3

**`src/backend/core/workflow/WorkflowTriggerService.ts`** (1642, 12 importers): the class stays (1375 and its imports). `workflow/types.ts` and `triggers.ts` exist and are others, so a folder `workflow/trigger-service/` takes `constants.ts` (13), `interfaces.ts` (3) and `helpers.ts` (8 functions). `workflow/index.ts` exports the interfaces too, and neither constants nor helpers.

**`plugins/gen-ui/src/shared/genui/guard.ts`** (2919, 11 importers) becomes `genui/guard/`:

| File | Holds | Lines, about |
| --- | --- | --- |
| `constants.ts`, `interfaces.ts` | node types and the progress message; 4 interfaces | 10, 52 |
| `fields.ts` | checks against the registered schema | 170 |
| `repair-computed.ts` | `repairComputedFields`, `repairComputedRef`, `isValidComputedLocale` | 56 |
| `repair-node.ts` | `repairNode`, `repairNodeFields` (718 alone), and what calls them back: `repairItems`, `repairListItems`, `isRepairableListItem`, `repairTabs`, `repairAccordion`; `repairGenuiSpec` | 960 |
| `repair-parts.ts` | the repairs that call no node | 375 |
| `echart.ts` | `sanitizeEChartOption`, its expression and its budget | 80 |
| `count.ts`, `validate-node.ts`, `validate.ts`, `process.ts` | counting; one node; the whole spec; `processGenuiSpec` and the partial repair | 160, 570, 180, 265 |

With that place for `isRepairableListItem` there is no cycle at run time (checked with a script over the syntax tree). `plugins/gen-ui/src/shared/index.ts` exports only today's public names.

**`src/backend/core/home/harnessHome.ts`** (2051, 9 importers) becomes files in `home/`:

| File | Holds | Lines, about |
| --- | --- | --- |
| `constants.ts`, `types.ts`, `interfaces.ts` | the 3 public constants; `HarnessHomeRecordRead`; the interfaces | 10, 6, 130 |
| `context.ts` | `runtimeContext` with `configureHarnessHomeContext`, its only writer; paths, errors, `registry` | 120 |
| `record.ts` | reading, checking and writing the record; `heldRecordLocks` with `withRecordLock` | 260 |
| `lease.ts` | `claimHarnessHome`, `liveLeases` | 86 |
| `validate.ts` | `validateHarnessHomeTarget`, `checksOf`, allowed roots | 215 |
| `copy.ts` | copy, manifest and staging folder | 245 |
| `state.ts` | `harnessHomeState`, `resolveHarnessHomeForRead`, layout of the record | 315 |
| `start.ts` | `resolveHarnessHomeAtStart` (481, moved whole) | 485 |
| `choose.ts` | `chooseHarnessHome` | 140 |

It moves the folder of the user's data, so it is the last one and alone in its review. Its tests may change only in their import paths. `home/index.ts` names the public exports. What the file exports again from `locations.ts` is exported by the index from there.

## Queued

The owner asked to queue the splits that get in the way of the Prompt Studio work on branch `DECAF-895-prompt-studio`:

- `src/backend/core/llm/LlmService.ts` (lot 2) - queued, not split now.
- `plugins/core/src/ui/api/types.ts` (lot 2) - queued, not split now.

`src/backend/core/home/harnessHome.ts` stays a last round.

## Surface

None - no route changes; the exported names of every package entry stay the same

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. how a long file is split, copied by the next 34 | `constants.ts`, `types.ts`, `interfaces.ts`, one file for each subject, direct imports | an `index.ts` or the old file exporting all again: hides where a name lives and makes helpers public |

## Criteria

### S1: lot 1 (P1)

**Acceptance Criteria**

1. WHEN a file of lot 1 is split THEN `LONG_FILES` SHALL lose its line in the same commit, and `npm run lint` SHALL exit 0
2. The files made by this work SHALL have at most 1500 lines each
3. The names exported by `src/shared/index.ts` SHALL be the same set before and after, types included
   - `asUsage`, `toFiniteNumber`, `toPositiveInteger` → absent
4. The body of every moved declaration SHALL be equal to the one it had, but for `export` and formatting
5. WHEN a commit of this work is made THEN root `tsc`, front-end `tsc` and the unit and integration tests of the area SHALL pass at that commit
6. The tests SHALL change only in import paths and in lists of file paths, with the same assertions and the same number of cases

### S2: lot 2 (P1)

**Acceptance Criteria**

7. The names exported by the `ui` entry of gen-ui, by `@decaf-ts/harness-core/ui/common` and by `@decaf-ts/harness/llm` SHALL be the same sets before and after, types included
8. WHEN lot 2 is complete, and again after lot 3, THEN `npm run build:plugins` and the front-end build SHALL exit 0
9. WHERE a test searches the content of a split file, it SHALL search every file that came from it
   - `own-texts.test.ts` → the file with `TASK_STATUSES`; `persistent-connections.test.ts` and `baseline-inventory.test.ts` → the files of `llm/` with what they look for
10. The files of lot 2 SHALL meet criteria 1, 2, 4, 5 and 6

### S3: lot 3 (P1)

**Acceptance Criteria**

11. The names exported by `workflow/index.ts`, `home/index.ts` and the `shared` entry of gen-ui SHALL be the same sets before and after, types included
12. The tests of the harness home SHALL all pass, with none skipped and no change but import paths
    - `harness-home.test.ts`, `harness-home-fix2.test.ts`, `config-home.test.ts`, `folders.test.ts` (its line 321 holds the path as text, used by another process), `sandbox-protected-home.test.ts`
13. WHEN the server starts with a stored choice of folder, with a pending copy, and with a missing folder THEN it SHALL act as before the split, shown by those tests
14. The test `child-environment.test.ts` SHALL name the file that now uses each function of `lockOwner.ts`, and `decaf-naming.test.ts` SHALL list every file of `guard/`
15. The files of lot 3 SHALL meet criteria 1, 2, 4, 5 and 6
16. The split SHALL add no import cycle at run time, as `npm run test:circular` and a comparison with the result before show

Documents that name a moved file change in its commit: `PARITY.md`, `src/backend/core/AGENTS.md`, `workdocs/architecture.md`, `workdocs/ai/project/{ARCHITECTURE,INTEGRATIONS}.md`, `plugins/studio-workflows/src/ui/undrawn/harness-block-palette/README.md`.

## Roadmap

Not part of this round. Sizes are file / largest block. Each group gets its own plan, and no class is cut before its state and callers are read.

| Order | Files | How to approach |
| --- | --- | --- |
| 1. class or function just under the limit | `GitRepositoryService` 1580 / 1369; `GitTaskDeliveryService` 1603 / 1430; `workflow/executor.ts` 2187 / 1441; `ScheduleService` 1726 / 1450; usage `screens.component.ts` 1637 / 1463; browser `dom/service.ts` 1560 / 1500 | take out what is around the class, as here. The executor is one function, not a class: the rest leaves first. `screens` may still pass the limit with its imports: then a tab becomes a component. `DomService` is exactly 1500 alone, so a group of methods has to leave it |
| 2. `src/backend/server/bootstrap.ts` | 3516 / 1502 (`bootstrapHarnessServer`) | first the other 2000 lines by subject; then cut the function in phases of start, keeping their order and what each closes on failure. Start and stop tests first |
| 3. class over the limit, 26 files | from `BudgetService` (1516) to `PluginLoaderService` (4922); the others are in `LONG_FILES` | one by one, never in lots. Read which fields each group of methods uses; a group with state of its own becomes a service or a store, a pure one becomes functions. In an API client, one client for each domain. In a screen, a part becomes a component. Start with the smallest, and with a class that has good tests |
| 4. `TaskFlowService.ts` | 17861 / 17074 | on hold by the owner; not touched |

## Skills

The implementer and the reviewer load them before the first file.

| Skill | Why |
| --- | --- |
| `typescript` | modules, `import type`, names; its `I` prefix is open question 1 |
| `safe-refactor` | moving code with proof that behaviour stays |
| `vitest` | the suites and the tests that hold paths |
| `harness-plugin` | lots 2 and 3 change the core and gen-ui plugins: the structure test runs after |
| `harness-ui-components` | lot 2: folders and file names inside `src/ui` |
| `decaf-angular-testing` | lot 2: the specs of gen-ui and core |
| `code-reviewer` | reviewer: the diff, with `git diff --color-moved` for criterion 4 |

## Out of scope

| Excluded | Why |
| --- | --- |
| Any change of behaviour, name or signature | a move can be reviewed only if it is just a move |
| `TaskFlowService` | owner: not now |
| The other 34 files | the roadmap above |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| importers of a moved name | changed to the new file | no second path for a name; 84 files for `LlmService` | n |
| files of types over the limit | cut by domain | one `interfaces.ts` would still pass 1500 lines | n |

**Open questions:** (answered by the approval: the recommended choice of each one holds)

1. `open` - **`I` on interfaces.** The `typescript` skill asks for it, and most interfaces here do not have it. Recommended: keep the names now, and propose the renaming later as work of its own, because it changes public names and would hide the move in the diff.

## Differences from the source

None - no source draws a screen

## Sources

- request of the owner, relayed by the coordinating session on 2027-01-01 - binding - three lots of three, constants, types and interfaces apart, no `index`, `TaskFlowService` untouched, a roadmap for the rest
- `eslint.max-lines.js` - binding - the limit and the list that only shrinks
