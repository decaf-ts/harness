# AGENTS.md - chat

`@decaf-ts/harness-chat` (id `chat`): the chat of the harness. Layout and rules: skills `harness-plugin` and
`harness-ui-components`.

## Where things are

- `src/ui/components/chat/`: `ngx-decaf-harness-chat` (`DcfHarnessChatComponent`), placed with `[host]`
  (`HarnessChatHost`, `host.ts`); projected places `[chatComposerEnd]` and `[chatFooter]`.
- `src/ui/components/<name>/`: its parts, tag `ngx-decaf-harness-chat-<name>`, class
  `DcfHarnessChat<Name>Component`. The goal strip above the composer is `components/goal-bar/`; the page
  supplies its goal signal and verbs through `HarnessChatHost` (`goal`, `editGoal`, `pauseGoal`, `resumeGoal`,
  `clearGoal`).
- Every box that opens above the composer goes through the one dock box of the chat
  (`theme.dockStack` / `theme.dockBox` / `theme.dockEnter` / `theme.dockLeave` in
  `components/chat/theme.ts`, drawn inside `composerStack` before the new-conversation strip and the
  composer card): the `@` picker, the `/` command menu, the command popup, the question dock, the
  approval dock, the PIN or credential form and the goal bar. A new box takes the look with no style of
  its own; the inner component drops its own card, radius, background and animation through its
  `theme` or `className`; the box scrolls vertically only and its text wraps whole.
- Markdown is drawn by the reader of the core plugin (`ngx-decaf-harness-markdown`); the message gives it the code block of the chat.
- Non-human `user/message` sources (`goal`, `schedule`) render as collapsible turn-trigger notices in the chat; the durable message and its model-facing content stay unchanged (live and reload).
- `src/ui/services/`: `AgentChatService`, the transports' adapters, the `/` and `@` controllers
  (`slash.controller.ts`, `at-file.controller.ts`) and the one of the agent's question (`question.controller.ts`),
  the model favourites (`model-favorites.service.ts`, root, `dcf-harness.chat.model-favorites`) and the catalogue
  flattening `modelsOf` (`model-catalog.ts`), shared with Prompt Studio and the Workspace page. `src/ui/tokens/`: the `AGENT_*` tokens.
- `src/ui/theme/line.ts`: the line, the card and the text block of the skill and tool rows.
- `src/ui/provide.ts`: `provideHarnessChat`, called once by the application. It also binds `HARNESS_CHAT_PARTS`, the
  providers of one whole chat (transport, command transport, `AgentChatService`, command catalogue, client commands):
  `createEnvironmentInjector([...parts], parent)` makes another chat that shares nothing of a conversation.
- The Workspace page binds the chat in `plugins/workspaces/src/ui/components/chat/`.
- `AgentChatService.send` reads the conversation, chat, model choice, knowledge ids and attachments once when called; a conversation forgotten meanwhile (`forgetSession`, dropped sends raise `AgentChatConversationGoneError`) sends nothing, and results reach the caller through `AgentChatSendOutcome` (`tracksSendOutcome`). The chat clears the composer only while it still holds what was sent; a gone conversation gives the draft back after newer text, never over it.

## Boundaries

- `src/shared/` is the only path of this plugin that `src/ui` may import (`@decaf-ts/harness-chat/shared`). No
  `node:*`, Nest or Angular import.
- `src/backend/`: the bundle only declares the skill source panel for the server catalogue. The plugin has no table, route, tool or setting.
- `src/ui/` never imports a `backend` folder nor `src/frontend`.
- The chat never names the workspace service, its API or the router: what it needs comes from the host.
- The plugin is locked on: never make anything depend on it being off.

## Tests

Angular specs beside `src/ui` run with `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`;
the structure tests are `tests/unit/structure/chat-*.test.ts`, the server ones
`tests/integration/server/chat-plugin.test.ts`.


## Split view

The Workspace page draws one or two panes with `DcfHarnessWorkspacesPanesComponent`; `DcfHarnessPanesService` owns the focused pane and the address (`split`, `splitWorkspace`), and each pane has its own `DcfHarnessConversationService`. `HARNESS_WORKSPACE_PAGE` answers for the focused pane outside a chat and for the pane's own conversation inside a chat.
