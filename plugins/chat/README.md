# @decaf-ts/harness-chat

The chat of the harness. Always on: with it off the Workspace page is empty, so it cannot be disabled or removed.

- `src/shared/` - what `src/ui` and other plugins may import: the contracts of the chat.
- `src/backend/` - the catalogue entry of the skill source panel only: the plugin keeps nothing on the server and serves no route.
- `src/ui/` - the Angular side: the chat (`ngx-decaf-harness-chat`, `components/chat/README.md`), its parts, services
  and tokens. `@decaf-ts/harness-chat/ui` for the components, `.../ui/shell` for what the application needs at start
  (`ChatPlugin`, `provideHarnessChat`, `HARNESS_CHAT_AGENTS`). The agents plugin binds its callable agents to the
  `HARNESS_CHAT_AGENTS` source; without a bound loader the source stays empty.
- `src/ui/services/model-favorites.service.ts` (`DcfHarnessChatModelFavoritesService`) owns the model favourites of the
  browser under `dcf-harness.chat.model-favorites`, shared by the chat, Prompt Studio and the Workspace page;
  `src/ui/services/model-catalog.ts` (`modelsOf`) flattens the provider catalogue into the selector model list.

## Manifest

`package.json#decaf.plugin`: id `chat`, capability `panels`, no settings. In `DEFAULT_ENABLED_PLUGINS` and
`LOCKED_PLUGINS` (`src/backend/core/config.ts`).

## Develop

    npm run build
    npm run lint
