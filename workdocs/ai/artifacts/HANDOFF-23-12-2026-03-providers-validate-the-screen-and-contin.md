---
generated_at: 2026-12-23T04:52:17Z
author: claude/claude-opus-5-6
session: 307bf505-b673-4657-93b4-86598a0fe139
goal: "Providers: validate the screen and continue"
---

# Handoff: providers

## Goal of next session

Continue the providers subject with the owner. First thing: the owner validates the screen in the browser and says what to
change. Nobody has seen it in a browser nor used a real provider. Start nothing before the owner speaks.

## How the owner works

- Answers in Portuguese, caveman mode full, short. A question gets an answer, not an action. Do not dispatch anyone while the
  owner is still deciding; say in the first line who runs, doing what, and whether it writes files.
- Orchestrator mode with subagents: the task goes in an ai-memory page (`prompts/...`, workspace `default`, project
  `decaf-ts-harness`), implementer sonnet medium, reviewer opus medium. The session writes no code. No planner for this subject.
- Ask whether to use a worktree when it is not said: the owner decides per task. When there is one, it is temporary: finish,
  merge into `refactoring`, push, remove it.
- The owner validates the screens. No browser checks and no screenshots by agents.
- Compose with components of the library or of the harness; no new component without asking first.
- Tests and builds under a memory watchdog, at most 4 jest workers. Commit subject `DECAF-895 <type>(<scope>): <summary>`, no AI
  attribution. Never name the product of the reference pictures in files or commits.

## State of play

Done, reviewed and pushed (merge `55806d2c`): the providers screen, its server side and the chat.

- **Screen** (Settings, Providers): title and buttons outside the card, providers on the left as tabs, form on the right, no
  save button (saves on change through the one queue of `plugins/core`), a draft that is created when its address is valid.
- **Models**: fetch (they arrive turned off, with what the endpoint tells), add by hand, edit window with advanced settings, switch,
  order by drag, test of one model. The first enabled one is the fallback. A provider may have no model; it is offered only when
  it is on and has an enabled model.
- **Server**: reasoning levels, reasoning mapping, vision and max tokens by model; a typed key goes only to the host it was
  typed for.
- **Chat**: starts on the last model used in the workspace, a new workspace on the default of Settings, Workspace; changing provider
  goes to the last one used of it; memory in the table of `LastUsedModel`.

Also done, reviewed and pushed (`29c09055` to `97581c31`):

- **Contract**: `ProvidersPlugin extends HarnessPlugin` (`plugins/providers/src/ui/plugin.ts`). The settings section of a plugin is a
  model (`settings`) or a layout (`layout`, loaded when it opens). `provideHarnessProviders()` stays as one line of
  `app.config.ts`, only for `HARNESS_PROVIDERS_API`: the chat and the preferences are outside the injector of the plugin.
- **Skills**: `harness-settings` is new; `harness-ui-components` starts from the plugin; `harness-plugin` and the five creator
  skills were corrected. Each rule lives in one skill and the others point to it.

Nothing of this session is open: no worktree, no branch, no running agent, no uncommitted file.

**Another session has open work in the same checkout** (terminal, bottom panel of the workspace, settings sections read from the server
catalogue: `plugin.ts` and `panels.ts` of core, `plugin-settings.registry.ts`, `PluginLoaderService.ts`, two lines of the skills). Do not
commit nor undo it. When it lands, check that the providers section still opens and that `harness-settings` says the same as the code.

The app must be restarted to show the providers screen. Last full run, before the last merge: server 4651 passed, screens 3653 passed; the
known red are listed below. After the merges only the affected suites ran.

What the owner should check in the browser: add a provider and see it saved by itself; fetch, turn on, drag, edit and test a
model; change the host and see the key asked again; rename and delete; the chat with a real provider; restart and find everything;
light and dark, wide and narrow.

Known and open:
- `BUG-23-12-2026-07`: a turn already running can still send a new key to the old host when both change together.
- `BUG-23-12-2026-08`: under jest with RAM persistence the git and settings plugins do not register; the real command works.
- Red before this work: 6 screen tests (`asset-row`, `chat-message-editor`, `harness-path-input`; `BUG-23-12-2026-02` and `-03`) and
  `checkbox-switch-css` (`BUG-23-12-2026-04`).
- Folders `/tmp/harness-jest-home-*` left by old test runs: their removal was refused by the permission check; the owner can delete
  them. New runs leave none.

## Open decisions

- Not implemented on purpose, because the server does nothing with them yet: PDF and video input, structured output, native web search,
  system messages in the middle of a conversation, automatic configuration of a model, the group of preconfigured providers, and
  the three other protocols (only `openai-completions` works).
- "Last model of a provider" counts across all workspaces, and the memory keeps the model but not the reasoning level: chosen by the
  implementer, told to the owner, not confirmed.
- Usage and quota of the providers is a separate plugin, analysed and not started
  (`workdocs/ai/analisys/ANALYSIS-22-12-2026-providers-and-usage.md`).

## Skills to use

- `harness-settings`: the settings page, model or layout, the contract, saving.
- `harness-plugin`: how a plugin declares itself, persistence.
- `harness-ui-components`: any component, menus and dialogs.
- `decaf-angular-renderer`: the forms and the layout are models drawn by the renderer.
- `dmc-orchestrator`: the mode this session ran in, with subagents.

## Artifacts

- Plugin: `plugins/providers/` (`AGENTS.md`, `README.md`), layout `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts`, models
  `plugins/providers/src/shared/models/CustomProvider.ts` and `CustomProviderModel.ts`
- Chat rule: `src/ui/harness/workspaces/model-choice.ts`
- Decisions of the owner about the screen: ai-memory page `prompts/providers-screen-spec.md` (expires 2026-12-25)
- `workdocs/ai/artifacts/BUG-23-12-2026-07-provider-key-rotates-before-the-provider.md`
- Other session, plugin contract queue: `workdocs/ai/artifacts/HANDOFF-23-12-2026-02-plugin-contract-in-core-and-the-settings.md`
