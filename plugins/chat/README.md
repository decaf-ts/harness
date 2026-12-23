# @decaf-ts/harness-chat

The chat of the harness. Always on: with it off the Workspace page is empty, so it cannot be disabled or removed.

- `src/shared/` - what `src/ui` and other plugins may import: the contracts of the chat.
- `src/backend/` - an empty bundle: the plugin keeps nothing on the server and serves no route.
- `src/ui/` - the Angular side: `plugin.ts` (`ChatPlugin`), `shell.ts` and `public-api.ts`.

## Manifest

`package.json#decaf.plugin`: id `chat`, capability `panels`, no settings. In `DEFAULT_ENABLED_PLUGINS` and
`LOCKED_PLUGINS` (`src/backend/core/config.ts`).

## Develop

    npm run build
    npm run lint
