# AGENTS.md - chat

`@decaf-ts/harness-chat` (id `chat`): the chat of the harness. Layout and rules: skills `harness-plugin` and
`harness-ui-components`.

## Boundaries

- `src/shared/` is the only path of this plugin that `src/ui` may import (`@decaf-ts/harness-chat/shared`). No
  `node:*`, Nest or Angular import.
- `src/backend/`: an empty bundle. The plugin has no table, route, tool or setting.
- `src/ui/`: `plugin.ts` (`ChatPlugin`), the light entry `shell.ts` and `public-api.ts`. It never imports a `backend`
  folder nor `src/frontend`.
- The plugin is locked on: never make anything depend on it being off.

## Tests

Angular specs beside `src/ui` run with `npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'`;
the structure tests are `tests/unit/structure/chat-plugin-structure.test.ts`, the server ones
`tests/integration/server/chat-plugin.test.ts`.
