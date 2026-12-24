---
generated_at: 2026-12-24T01:11:20Z
author: claude-code/claude-opus-5-6
session: cb063c12-582b-4d62-ae5f-020f42692857
goal: "bring every plugin but voice to the structure contract"
---

# Handoff - bring every plugin but voice to the structure contract

Repository `/home/demerson/development/pdm/harness`, branch `refactoring`, pushed at ca9aad3f.

## Goal of next session

Empty the table of pending work of `tests/unit/structure/plugin-structure.test.ts`, plugin by plugin, except `voice`. The owner looks at each plugin in the running application before the next one.

## How to work (the owner's orders)

1. **Orchestrator mode**: `/dmc-orchestrator claudeb`. The session delegates, it does not write code.
2. **Models**: Opus writes the spec, once, with the `spec-lean` skill (it is the planner's work). After it there is **no planner run** per plugin. Sonnet implements and another Sonnet, clean context, reviews. No credit left in `claudeb` -> `claudep`.
3. **Own worktree**, from `refactoring`: `.claude/worktrees/plugin-structure`, branch `spec/plugin-structure`. **Merge only when the owner says so.**
4. **No browser validation by any agent.** The owner validates.
5. **After each plugin is reviewed and approved**: build, start the worktree's server again on **its own port** (below), report, and **wait for the answer** before the next plugin. Never stop nor use the owner's 4210 and 3480.
6. **`voice` stays out**: another session works on it (also in `/home/demerson/development/pdm/harness-voice-microphone`). The owner releases it later or gives it to that session. Its entry in the pending table is not touched.
7. Root `AGENTS.md`, "Creating or changing a plugin", goes in every prompt: skill before, contract during, structure test after. Never loosen a rule nor add a pending entry.
8. **Caveman mode, level full, the whole time.** In Portuguese. It is left only to answer when the owner asks for more information, and comes back in the next message.
9. **The report of a delivery is this and nothing else**, with the full address:

   ```text
   Plugin skills entregue. Veja: http://localhost:4211/settings/skills
   ```

   No list of files, tests or decisions. A failure or something not checked goes in one more line. A plugin with no page: "Plugin creator entregue. Sem tela."
10. Do only what was asked; propose, then wait.

## State of play

- **Done, pushed**: contract of decorators (`workdocs/ai/skills/harness-plugin/references/decorators.md` and `decorators-examples.md`), structure test (rules in `plugin-rules.ts`), mandatory flow in `AGENTS.md`, all reviewed.
- **Done, pushed, merged by the owner's order without a review of its last rounds** (merge at the top of `refactoring`): `dummy` complete as the plugin to copy, with a form page and a layout page; in the core, `HarnessSettingsHandler`, the card of fields, the delete question, the failure alert on top of the page; the page of a plugin that is off, drawn whole and disabled. Tests pass; the first review (before those rounds) is answered. The owner saw pictures, not the merged application.
- **In flight**: nothing.
- **Blocked**: `voice`, by the owner.

## The queue

The names are in `PENDING` of the test: it is the source, this is the order I suggest, small to large. "Spec" is a `.component.spec.ts`; "export" is a line in `src/ui/public-api.ts`.

| # | Plugin | Missing | Page to show the owner |
|:--|:--|:--|:--|
| 1 | `workspaces` | `AGENTS.md` | none, only say it |
| 2 | `memory` | `shared/defaults.ts` imports `node:crypto`: move it to the backend | Settings, Memory |
| 3 | `skills` | spec of 1 component | Settings, Skills |
| 4 | `git` | specs of 2 | Workspace, Changes tab |
| 5 | `core` | specs of 2 | Settings, General |
| 6 | `creator` | 2 models out of a `models` folder and without `@expose("never")` | none, only say it |
| 7 | `browser` | `public-api.ts` with 2 components | Workspace, browser panel |
| 8 | `files` | `public-api.ts` with 4 components | Workspace, Files tab |
| 9 | `commands` | specs of 3, export of 2 | Settings, Commands |
| 10 | `chat` | specs of 4 | Workspace, chat |
| 11 | `providers` | specs of 5, export of 5 (`src/cli/ui` included) | Settings, Providers |

The spec may group the small ones; each still goes to the owner on its own.

Not in this queue, only noted: moving the layouts of `skills`, `commands`, `hooks` and `providers` to `HarnessSettingsHandler` and to the page of a plugin that is off. The owner has not ordered it.

## Build and start, on another port

The owner keeps 4210 and 3480 for himself. In the worktree:

```bash
npm --prefix plugins/<id> run build
HARNESS__OPEN_BROWSER=false npm start
```

- `npm start` (`bin/ng-serve.mjs`) sees 4210 and 3480 held by a process outside its folder and takes the next free ports, API and page, matching the client and the CORS to them. Normally the page is 4211. **Read the real address in its log** and use that one in the report. Not tried from a worktree: check in the log that it left 4210 alone, the first time.
- It rewrites `src/frontend/src/environments/environment.ts` and the plugin list: never commit those by accident.
- Start it in the background, and stop only the processes you started, by their pid.
- The API loads `dist/` of each plugin and `lib/` of the core: without a build it runs the old server code (it happened with `voice`: 404 on new routes). The client compiles from the source.
- `.env.local` is not in git: link it from the main checkout, never print it.
- The data of the owner is in `.harness/` of the main checkout: check where the worktree reads it from, or he will see an empty application; ask him before pointing two servers at the same data.
- **Links**: in a worktree with `node_modules` linked to the main checkout, `node_modules/@decaf-ts/harness-*` point to the plugins of the MAIN checkout. The server would load those. Link each one to the worktree, and check it.
- Never run `npm run lib:sync` nor an install without the owner's word.

## Open decisions

- `CommandsBodyModel` extends `HarnessLayoutModel` (the owner wrote it); the contract says inner models extend `Model`. Asked, not answered: ask again when `commands` comes.
- An exception declared by the plugin itself, by a decorator on the model or layout: talked about, not ordered.
- `@uislot` in a child class loses the row and width of its base (`layout-contract.spec.ts`, marked `QUIRK`), and a base class of settings layouts waits for that fix: not ordered.

## Skills to use

- `dmc-orchestrator`: the mode, with `claudeb`.
- `spec-lean`: the one spec, and its approval by the owner before building.
- `runner`: the only way to launch `claudeb` and `claudep`.
- `harness-plugin` and `harness-ui-components` (repository): mandatory before touching a plugin.
- `decaf-angular-testing` (repository): the specs that are missing.

## Artifacts

- `tests/unit/structure/plugin-structure.test.ts`, `plugin-rules.ts`
- `workdocs/ai/analisys/settings-layout-contract.md`: what a layout may declare, tested case by case
- `plugins/dummy/`: the plugin to copy
- Bugs found and not fixed: `workdocs/ai/artifacts/BUG-23-12-2026-23-*` and `-24-*` (questions of the agent)
- Known failures of the suites, not of this work: `usage plugin structure > C48`; 3 of `creator-scaffold`, 3 of `harness-path-input`, 1 of `chat-message-editor`; 3 unhandled "No Component registered under span" in the frontend run
