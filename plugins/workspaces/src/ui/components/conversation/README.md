# conversation

`DcfHarnessWorkspacesConversationComponent` (`ngx-decaf-harness-workspaces-conversation`): the groups Conversation (title,
id, state, last change, model, provider, reasoning, approval mode) and Cost (total, tokens, calls, budget, caps), from
`WorkspaceService`, `GET /ai/cost/totals` and `GET /ai/budget`. A failed read stays in Cost, with "Try again".

Spec: `conversation.component.spec.ts`.
