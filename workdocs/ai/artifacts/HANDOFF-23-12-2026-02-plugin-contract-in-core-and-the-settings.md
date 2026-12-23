---
generated_at: 2026-12-23T03:06:43Z
author: claude-code/claude-opus-5-6
session: f8494da2-10d4-4633-aa7e-b9c9c70e2695
goal: "Plugin contract in core and the settings queue"
---

# Handoff — plugin contract in core, and the settings queue

## Goal of next session

1. Close the worktree `/home/demerson/development/pdm/harness-core` (branch `task/core-plugin`): show the owner the
   final tree of `plugins/core` and `plugins/terminal`, get the OK, merge into `refactoring`.
2. Commit what waits in the main checkout after the owner has looked at it (see State of play).
3. Then the queue below, one item at a time, only when the owner says so.

It replaces `HANDOFF-23-12-2026-01-migrar-os-settings-models-para-a-estrutu.md`; its survey table and approved model
structure are still valid.

## How the owner works

- Answers in Portuguese, short. Do only what was asked; what was not asked stays as it is. An idea goes in one line, never
  into the brief of a delegate. A dictated list is the whole scope.
- Delegate to subagents; the session itself does not change code. A question gets an answer, not an action.
- The owner looks at the screens: no browser checks and no screenshots by agents.
- Commit subject `DECAF-895 <summary>`, no AI attribution, one commit for what is ready, then push to `refactoring`.
- Another session (`[Harness] PROVIDERS`) works on the same branch. Re-read before editing, no force push.

## State of play

**Pushed** (`c88bf138` to `0a4f9cb0`): SDK helpers (`@decaf-ts/harness-plugin-sdk/utils` and `/sse`), Git and Terminal
declaring their own panels, settings and texts, the Changes and History tabs, six bug files.

**In the main checkout, not committed, waiting for the owner to look:**
- Left sidebar of the workspace: two states only, expanded or rail
  (`src/frontend/src/app/components/shell/root-shell.component.*`).
- Workspace dropdown with search (`src/ui/harness/workspaces/harness-workspace-sessions-list/`).
- `workdocs/ai/analisys/ANALYSIS-22-12-2026-plugin-screens-in-harness-main.md`.

**In the worktree `/home/demerson/development/pdm/harness-core`, branch `task/core-plugin`: finished, three local commits, not
pushed, not merged, no screen looked at.** It merged without conflict with `refactoring` at `0a4f9cb0`; the uncommitted work
of the main checkout also edits `root-shell.component.spec.ts` (one import there), so commit that first.
- `0863954c`: plugin `settings` becomes `core`; settings components in `plugins/core/src/ui/components/settings/`. The old
  package name in the patch overlay is read as the new one (`src/backend/server/patch.ts`).
- `af1b52f4`: `HarnessPlugin` and `provideHarnessPlugins()` in `plugins/core/src/ui/plugin/`, `TerminalPlugin` in
  `plugins/terminal/src/ui/plugin.ts`, list written by `bin/plugin-list.mjs`. Git and the others are unchanged.
- After the merge: link `node_modules/@decaf-ts/harness-core` to `../../plugins/core`, remove the `harness-settings` link and a
  leftover `plugins/settings`, `npm run build`, `npm run build:plugins`, restart, `npm run test:integration` (two
  `terminal-plugin-boot` cases failed in the worktree with `--preserve-symlinks`, probably its linked `node_modules`).
- With Terminal off: a tab the person had open stays and shows an "Enable to use" link instead of the last output; what
  it shows after ON was not seen with a real terminal.
- The default save sends the form values as they are, text for numbers: a plugin with number fields converts them, as
  Terminal does.

## Decisions made

- One class per plugin extends a base that already loads and saves; it overrides only the exception. The harness provides the
  loader, not the application; no plugin is written by hand in the application.
- Providers of a plugin live in its own injector, created when it is on and destroyed when it is off.
- `@panel` belongs on the settings model, as in `harness-main`. Do not bring its page outlet nor its renderer: they break the
  Ionic route cache (see the analysis file).
- Loading plugin UI at run time, without compiling, is for later.
- `components/settings` holds only what was made for settings; general components sit directly in `components`. The modal
  (`src/ui/harness/modal`) goes there when nothing in `src/ui` uses it any more. `src/ui` is meant to disappear.
- A plugin that is off keeps its card in the right panel launcher, dimmed, with "Enable to use" (owner, 2026-12-23):
  done in `90b7221a`.
- A select never has an unlabelled value: `parseSelectOptions`, applied by the settings item.

## Queue

1. Contract applied to Git and the other plugins, replacing their loose load/save functions and `GitSettingsPanel`.
2. Settings page reading the server catalogue; a plugin that is off must still show its section.
3. Settings models: General, Workspace, Webhook, Workflow, Skills, Files.
4. Gen UI, Memory and Modlens must save: the model exists, but there is no `registerModel`, no load or save, and the backend
   reads the environment.
5. A UI adjustment in General that the owner announced and has not described yet.
6. Files and Browser are still registered by hand in the application.

## Open decisions

- Workflow has two settings models, against "one per plugin".
- The bugs filed on 2026-12-23 are reported, not scheduled.

## Skills to use

- `harness-plugin` — how a plugin declares itself, persistence.
- `harness-ui-components` — where components live, naming, menus.
- `decaf-angular-providers` — injectors and providers for the contract.
- `decaf-angular-testing` — specs.

## Artifacts

- Worktree `/home/demerson/development/pdm/harness-core`, branch `task/core-plugin`
- `workdocs/ai/analisys/ANALYSIS-22-12-2026-plugin-screens-in-harness-main.md`
- `workdocs/ai/artifacts/BUG-23-12-2026-01` to `-06`
- Reference code: `plugins/git/src/ui/panels.ts`, `plugins/browser/src/shared/models/BrowserSettings.ts`,
  `harness-plugin-sdk/src/shared/utils.ts`
- Original design: `/home/demerson/development/pdm/harness-main/workdocs/plugin-development.md`
