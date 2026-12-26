# What is left of `src/ui` goes to the plugins: report

**Base commit:** e176f22b28cc31988b631fa560a20b3f3d398c77 (planning). Each part writes its own base in `evidence/part-base` and in its report.

## Playbook: refactoring

Route: spec. The source is `TICKET-26-12-2026-02`; more than 10 files.

## Behaviour contract

What a person sees and does, what a spec finds and what the server is asked stay the same. Observed by: the 463 front-end spec files, `evidence/compare-ui.mjs`, and the first load. Exported names stay as they are; the entry that gives them changes.

## The pin

Every front-end spec that is green at the base of the part, plus `compare-ui.mjs`. Three drawn components of the side menu have no spec: writing them is the first commit of part 1. Numbers: `evidence/TRIAL.md`.

## Decision

**Who owns what many plugins use.** P1 minimal: leave it in `src/ui` under a new alias; lost, the ticket ends `src/ui`. P2 at the boundary: one entry of the core, `ui/common`, with the contracts, and the service of the page behind a token; chosen. P3 structural: a package of its own for the shared UI; lost, the owner decided on 2026-12-26 that the core is the shared plugin.

**How to move.** By a script with a table, in two commits for a part (scripts, then hand), instead of by hand: 526 files move, and a reviewer can run the script again.

## Throughput

- blocking first steps: `connections` step 4; then part 1, since `conversation-menu` needs its row
- independent workstreams: part 1 beside `connections` step 5; part 2 beside the server half of `conversation-menu`
- shared mutable state: `src/ui/harness/public-api.ts`, the three front-end tsconfigs, `app.config.ts`, `AGENTS.md`: parts in sequence
- smallest safe decomposition: four parts, one implementer each; part 3 alone in the tree

## Baseline gates

Measured in the copy (`evidence/TRIAL.md`); no suite was run in the repository. Each implementer measures its own base before the first edit.

## Complexity

Score: 6/10 - parts: 1 is 6 (a component of 2,000 lines split by hand, with a load that races with notices), 2 is 5, 3 is 6 (every plugin changes), 4 is 5. The move itself is tried and repeatable; the risk is in the split, in the token that may not be bound, and in tests that pass because their folder is empty. Five doors, none with stored data.

## Regression test

required: the specs of each part, moved with their titles, plus three new ones for the side menu and one for each user of `HARNESS_WORKSPACE_PAGE` that would go silent without it (`terminal.component.ts`, `pull-request.service.ts`). They guard: the list under notices, the panels that follow the open conversation.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: 33,400 lines that no route, slot or template draws are moved vs deleting them - the owner asked for a move; deleting is his word, and would spare most of part 4. The list: `evidence/MAP.md`.
- DECISION FLAGGED FOR REVIEW: undrawn screens of the core, files and workspaces go to `src/ui/undrawn` with `sideEffects: false` vs `components/` - 204 kB more in the first load otherwise.
- DECISION FLAGGED FOR REVIEW: files, git and terminal ask `HARNESS_WORKSPACE_PAGE` vs importing the workspaces plugin, which can never be turned off - the ticket refuses links between plugins, and this one would be a circle.
- DECISION FLAGGED FOR REVIEW: "no plugin importing another one that is not the core" is read as "no new link" vs removing the ones that exist - several were decided one by one (`AD-099`, `AD-114`), and removing them changes behaviour. One is new: files to chat, for the undrawn `at-file-composer`.
- DECISION FLAGGED FOR REVIEW: stories and test support stay in `src/ui` (`stories`, `testing`) vs the core or `.storybook` - they are of no plugin, and two stubs break the rules of one.
- DECISION FLAGGED FOR REVIEW: file, folder and class names stay long (`harness-workspaces-list`, `HarnessWorkspacesList`) vs the short names of the skill - the order was to refuse a rename that is not needed. The new components of part 1 have short names.
- DECISION FLAGGED FOR REVIEW: the bindings of integrations and the graph of tasks go to `projects` vs a plugin of integrations - none exists.
- DECISION FLAGGED FOR REVIEW: the icons go to `src/frontend/src/assets/harness/icons` vs the core - Angular refuses an asset outside `src/frontend`; the address stays.
- DECISION FLAGGED FOR REVIEW: between the two commits of a part some structure tests are red vs one commit - so that the reviewer can prove that the first is only the script.
- DECISION FLAGGED FOR REVIEW: the studio screens move to `studio-agents` now vs waiting for `agents-plugin`, which renames that plugin - its plan expects the move done.

## Tokens

- planner: not available
