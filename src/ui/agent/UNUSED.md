# `src/ui/agent`: what is left and can be deleted

No screen draws anything listed here, and no source file outside these folders imports them or `@harness/agent`
(C36, `tests/unit/structure/chat-unused.test.ts`, checks it). The chat lives in `plugins/chat`. Nothing was deleted:
the owner decides.

Each folder leaves with all it holds (component, template, styles, theme, spec and README). `index.ts` below is
`src/ui/agent/index.ts`: each step also removes the export lines of what it deletes. In the standards tests
(`b7` to `b16`), remove the folder from the list at the top and the assertions that read it; a test left with no
folder is deleted. Remove each i18n key from `src/frontend/src/assets/i18n/en.json` and `pt.json`. Each step also
removes its entries from this file, or C36 fails. `src/ui/harness/styles/INVENTORY.md` names theme files of these
parts in its "used by" column: each step also removes them there.

The seven steps were rehearsed all at once in a clone, not one commit per step (`REVIEW-E.md`). After the deletion and
the listed edits the three `tsc` passed; the frontend suite had only the 3 `path-input` baseline failures; jest failed
on the baseline `C48`, on the missing `decaf-naming` entry (now listed above) and on 7 assertions of `b14`, `b15` and
`b16` that read deleted files: remove them with their folders.

No `tests/e2e`, `tests/parity` or `tests/fixtures` file leaves: none names these parts.

## Order

### Step 1 - the `@file` composer wrapper

- `src/ui/files/components/at-file-composer`
  - For: A composer that wraps the chat composer with the `@file` picker and dock. The chat has its own `@file` search (`at-file.controller.ts`), so no screen draws this one.
  - Imported by: `src/ui/files/index.ts` (export line).
  - Leaves with it: its line in `src/ui/files/index.ts`; the `file composer` case and import of `src/ui/harness/workspaces/fallback-pipe.spec.ts`; `at-file-composer` in `COMPONENTS` and the composer assertions of C5 and C6 in `tests/unit/frontend/harness-ui/at-file-migration.test.ts`; its path in the `frozen` list of C12 (`tests/unit/structure/chat-move.test.ts`) and in the `ignores` of `eslint.config.js`; the mentions in `README.md`, `plugins/files/README.md`, `plugins/files/workdocs/4-Description.md`, `workdocs/5-HowToUse.md` and the README of `at-file-dock` and `at-file-picker`; the doc comment of `AtFileService`. No i18n key. `tests/e2e/at-file-composer.e2e.ts` drives the screen, not this component: keep it.

### Step 2 - the old chat screen

- `src/ui/agent/components/agent-chat`
  - For: The first composition root of the chat. The harness used it only as a type.
  - Imported by: `src/ui/agent/index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b13-standards.test.ts` (folder entry and the `agentChatTheme` assertions); the `agent-chat/README.md` assertion of `tests/unit/frontend/harness-ui/b11-standards.test.ts`. Once it is gone, nothing provides `AgentChatService` outside `provideHarnessChat`.

### Step 3 - parts only the old screen drew

- `src/ui/agent/components/chat-header`
  - For: Header bar with title, badges and history, knowledge-base and telemetry actions.
  - Imported by: `agent-chat`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b14-standards.test.ts`.
- `src/ui/agent/components/chat-history`
  - For: Conversation history drawer.
  - Imported by: `agent-chat`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b14-standards.test.ts`.
- `src/ui/agent/components/chat-history-item`
  - For: One row of the history drawer.
  - Imported by: `chat-history`, `chat-icons-sprite.spec.ts`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b14-standards.test.ts`; its cases in `chat-icons-sprite.spec.ts`.
- `src/ui/agent/components/chat-knowledge-base-selector`
  - For: Knowledge-base picker with upload.
  - Imported by: `agent-chat`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b7-standards.test.ts`.
- `src/ui/agent/components/chat-message-editor`
  - For: Inline editor of a sent message.
  - Imported by: `agent-chat`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b15-standards.test.ts`.
- `src/ui/agent/components/chat-structured-object`
  - For: Viewer of a structured object streamed by the agent.
  - Imported by: `agent-chat`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b15-standards.test.ts`.
- `src/ui/agent/components/chat-suggested-actions`
  - For: Starter prompts of an empty conversation.
  - Imported by: `agent-chat`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b16-standards.test.ts`.
- `src/ui/agent/components/chat-visibility-selector`
  - For: Private or shared selector of a conversation.
  - Imported by: `agent-chat`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b7-standards.test.ts`.

### Step 4 - the harness shell that no screen mounts

- `src/ui/agent/components/agent-composer-shell`
  - For: Composer card with projection slots and the permissions trigger.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b11-standards.test.ts`; its path in the `git status` list of `tests/unit/frontend/harness-ui/tokens-css.test.ts`; key `agent.composer.permissions`.
- `src/ui/agent/components/agent-session-header`
  - For: Session title and status bar.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b11-standards.test.ts`; the same list of `tokens-css.test.ts`; key `agent.session.menu`.
- `src/ui/agent/components/agent-settings-drawer`
  - For: Settings drawer drawn by the renderer.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b11-standards.test.ts`; the same list of `tokens-css.test.ts`; keys `agent.settings.title`, `agent.settings.empty`, `agent.settings.close`.
- `src/ui/agent/components/agent-sidebar`
  - For: Session sidebar with plugin status rows.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b11-standards.test.ts`; the same list of `tokens-css.test.ts`; keys `agent.sidebar.newSession`, `agent.sidebar.sessions`, `agent.sidebar.plugins`; the `ngx-decaf-agent-sidebar` rule of `src/ui/harness/styles/variables.css`. Keep `agent.sidebar.expand` and `agent.sidebar.collapse`: the header of the application uses them.

### Step 5 - the artifact panel

- `src/ui/agent/components/chat-artifact`
  - For: Artifact panel shell.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b8-standards.test.ts`.
- `src/ui/agent/components/chat-artifact-console`
  - For: Resizable console output of an artifact.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b13-standards.test.ts`.
- `src/ui/agent/components/chat-artifact-document`
  - For: Document viewer of an artifact. Imports `chat-artifact-skeleton`: delete both in the same step.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b8-standards.test.ts`.
- `src/ui/agent/components/chat-artifact-editor`
  - For: Editor of text, code and sheet artifacts.
  - Imported by: `chat-icons-sprite.spec.ts`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b8-standards.test.ts`; its cases in `chat-icons-sprite.spec.ts`.
- `src/ui/agent/components/chat-artifact-skeleton`
  - For: Loading placeholder of an artifact.
  - Imported by: `chat-artifact-document`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b13-standards.test.ts`.
- `src/ui/agent/components/chat-artifact-toolbar`
  - For: Selector of the artifact kind.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b13-standards.test.ts`.
- `src/ui/agent/components/chat-artifact-version-footer`
  - For: Version navigation of an artifact.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b13-standards.test.ts`.

### Step 6 - message parts and demo tools no screen draws

- `src/ui/agent/components/chat-agent-step`
  - For: One agent step of a workflow transcript.
  - Imported by: `chat-icons-sprite.spec.ts`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b13-standards.test.ts`; its cases in `chat-icons-sprite.spec.ts`.
- `src/ui/agent/components/chat-approval`
  - For: Approval card of a suspended graph run. The approval of the harness is in the chat component.
  - Imported by: `chat-icons-sprite.spec.ts`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b13-standards.test.ts`; `APPROVAL_THEME` and its cases in `tests/unit/frontend/harness-ui/success-text-contrast.test.ts`; its cases in `chat-icons-sprite.spec.ts`; keys `component.agent.chat_approval.*` (`title`, `run`, `payload`, `empty_payload`, `actions`, `approve`, `reject`). `plugins/workspaces/src/ui/components/chat/chat.component.spec.ts` asserts the tag is absent: keep or drop that line.
- `src/ui/agent/components/chat-attachment-part`
  - For: One sent attachment as image, text or file chip.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b8-standards.test.ts`.
- `src/ui/agent/components/chat-nested-agent`
  - For: Transcript block of a sub-agent.
  - Imported by: `chat-icons-sprite.spec.ts`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b15-standards.test.ts`; its cases in `chat-icons-sprite.spec.ts`.
- `src/ui/agent/components/chat-notification`
  - For: Toast stack of the old screen.
  - Imported by: `chat-icons-sprite.spec.ts`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b15-standards.test.ts`; its cases in `chat-icons-sprite.spec.ts`.
- `src/ui/agent/components/chat-progress`
  - For: Progress bar of a run.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b15-standards.test.ts`.
- `src/ui/agent/components/chat-suggestion-dialog`
  - For: Review modal of a generated suggestion.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b16-standards.test.ts`.
- `src/ui/agent/components/chat-tool-orders`
  - For: Demo tool result: order list.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b8-standards.test.ts`.
- `src/ui/agent/components/chat-tool-tracker`
  - For: Demo tool result: delivery tracker.
  - Imported by: `chat-icons-sprite.spec.ts`, `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b16-standards.test.ts`; its cases in `chat-icons-sprite.spec.ts`.
- `src/ui/agent/components/chat-tool-weather`
  - For: Demo tool result: weather.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b16-standards.test.ts`.
- `src/ui/agent/components/chat-workflow-status`
  - For: Workflow step list of a tool message.
  - Imported by: `index.ts`.
  - Leaves with it: `tests/unit/frontend/harness-ui/b16-standards.test.ts`.
- `src/ui/agent/components/chat-icons-sprite.spec.ts`
  - For: Spec of the icon sprite across the parts of steps 3, 5 and 6. Delete it here, after its last subject.
  - Imported by: nothing.
  - Leaves with it: its entry in `CROSS_COMPONENT_SPECS` of `tests/unit/structure/src-boundaries.structure.test.ts`.

### Step 7 - the entry, and the folder itself

- `src/ui/agent/models/AgentChatComposerModel.ts`
  - For: Decorated model of the composer. Nothing consumes it.
  - Imported by: `index.ts`, `agent-chat-models.spec.ts`.
  - Leaves with it: the spec below.
- `src/ui/agent/models/AgentChatMessageModel.ts`
  - For: Decorated model of a transcript entry. Nothing consumes it.
  - Imported by: `index.ts`, `agent-chat-models.spec.ts`.
  - Leaves with it: the spec below.
- `src/ui/agent/models/agent-chat-models.spec.ts`
  - For: Spec of the two models.
  - Imported by: nothing.
  - Leaves with it: nothing else.
- `src/ui/agent/services/AgentChatFakeTransport.ts`
  - For: Scripted transport of the demo page.
  - Imported by: `index.ts`, its spec.
  - Leaves with it: its spec.
- `src/ui/agent/services/AgentChatFakeTransport.spec.ts`
  - For: Spec of the fake transport.
  - Imported by: nothing.
  - Leaves with it: nothing else.
- `src/ui/agent/index.ts`
  - For: Barrel of the folder.
  - Imported by: `public-api.ts`.
  - Leaves with it: it goes with the folder; until then, remove the export lines of each step in that step.
- `src/ui/agent/public-api.ts`
  - For: Entry of the `@harness/agent` alias.
  - Imported by: the alias only (no source file imports it).
  - Leaves with it: the alias in `jest.config.cjs`, `src/frontend/tsconfig.json`, `src/frontend/tsconfig.spec.json` and `src/frontend/src/app/plugins/tsconfig.browser-app.json`.
- `src/ui/agent/ng-package.json`
  - For: Packaging entry left from the library.
  - Imported by: nothing.
  - Leaves with it: nothing else.
- `src/ui/agent/README.md`
  - For: README of the old entry.
  - Imported by: nothing.
  - Leaves with it: the `README.md` assertion of `tests/unit/frontend/harness-ui/b11-standards.test.ts`; its path in `DOCUMENTATION_FILES` of `tests/unit/plugins/gen-ui/decaf-naming.test.ts`.
- `src/ui/agent/UNUSED.md`
  - For: This list.
  - Imported by: nothing.
  - Leaves with it: `tests/unit/structure/chat-unused.test.ts` (C36); the `frozen` probes of C12 and the `ignores` of `eslint.config.js`; the `src/ui/agent` lines of `AGENTS.md`, `DESIGN.md`, `PARITY.md` and `workdocs/ai/skills/harness-ui-components`.

## Outside this folder

Independent of the steps above.

- `src/ui/harness/chat/harness-rewind-confirm`
  - For: Its own dialog that confirmed a rewind. The chat asks in the harness modal with the same content (`plugins/chat/src/ui/components/rewind-dialog`).
  - Imported by: `src/ui/harness/public-api.ts` (export line).
  - Leaves with it: that line; the `rewind confirm` case and import of `src/ui/harness/workspaces/fallback-pipe.spec.ts`; its mention in `src/ui/harness/README.md`; its three entries in `tests/unit/frontend/harness-ui/b1-standards.test.ts`; `REWIND_CONFIRM` in `tests/unit/structure/chat-unused.test.ts`. Keep the `rewind.confirm` keys: the chat uses them.

- `src/ui/harness/chat/harness-decisions`
  - For: Cards to choose between options. The chat shows the questions of the agent with `ngx-decaf-terminal-question`, in the dock of the approvals (`plugins/chat/src/ui/components/chat`).
  - Imported by: `src/ui/harness/public-api.ts` (export lines).
  - Leaves with it: those lines; its mention in `src/ui/harness/README.md`; its three entries in `tests/unit/frontend/harness-ui/b1-standards.test.ts`; `DECISIONS` in `tests/unit/structure/chat-unused.test.ts`.

## In `plugins/chat`, used only by these parts

After step 7 these have no reader; delete them in a last commit if nothing new uses them by then:

- `AGENT_CHAT_HISTORY_SOURCE` and `AGENT_CHAT_KNOWLEDGE_BASE_SOURCE` (`plugins/chat/src/ui/tokens/agent-chat.tokens.ts`).
- In `plugins/chat/src/shared/types.ts`: the artifact, console, history, knowledge-base, notification, order,
  tracker, weather, workflow, progress, nested-agent, agent-step, approval, message-edit, structured-object and demo types
  (`AgentChatArtifact*`, `AgentChatConsole*`, `AgentChatKnowledge*`, `AgentChatHistoryVisibility`,
  `AgentChatVisibility`, `AgentChatNotification*`, `AgentChatOrder`, `AgentChatTrackerStatus`, `AgentChatWeather*`,
  `AgentChatWorkflowStep*`, `AgentChatProgressEvent`, `AgentChatNestedAgentToolError`, `AgentChatAgentStepStatus`,
  `AgentChatApprovalDenial`, `AgentChatApprovalResume`, `AgentChatMessageEdit`, `AgentChatStructuredObjectEntry`,
  `AgentChatDemo*`). Some are also read by services of the chat: `tsc` says which.

## Proof of each step

Run from the repository root, after the step and before its commit:

```bash
./node_modules/.bin/tsc -p tsconfig.json --noEmit
./node_modules/.bin/tsc -p src/frontend/tsconfig.app.json --noEmit
./node_modules/.bin/tsc -p src/frontend/tsconfig.spec.json --noEmit
./node_modules/.bin/eslint src tests/unit/structure tests/unit/frontend plugins/chat
npm run test:frontend
NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/(structure|frontend|ui|plugins/gen-ui)/"
git grep -n '<folder or symbol deleted>' -- src plugins tests   # only comments and history may answer
```
