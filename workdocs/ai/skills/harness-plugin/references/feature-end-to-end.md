# One feature, one plugin, one model

Server and screen of a feature live in the same plugin and meet in `src/shared`. A piece of data has
**one** definition. Writing a model for the server and another one, or an interface with the same
fields, for the screen is a defect: they drift and the work is done twice.

```
plugins/<id>/src/
  shared/    THE model or contract: decorated model, request and answer types, errors, limits
  backend/   service (ModelService of that model), controller, tools, bundle
  ui/        component, transport; imports the model from ../shared
```

| The data is | Its one definition |
|:--|:--|
| Stored and shown or edited by the screen | a decorated model in `shared/models/`: `@table`, `@pk`, `@prop`, validation, and `@uimodel`/`@uielement` on the same class. The service stores it, the renderer draws it. Example: `plugins/files/src/shared/models/FilesSettings.ts` |
| Stored, and the screen sees only a part or a list of it | the type the screen sees, in `shared/`; the record in `backend/models/` wraps that type and never repeats its fields. Example: `FileQuote` in `plugins/files/src/shared/quotes.ts`, `SessionQuotes` in `backend/models/` |
| Not stored: request, answer, event | a type in `shared/`, used by the controller, the transport and the component |
| Used by another plugin | the owner plugin's `shared`, imported as `@decaf-ts/harness-<id>/shared`; the other plugin works when this one is off |

`shared/` imports no `node:*`, `@nestjs/*`, `@angular/*` or `@decaf-ts/for-nest`. A model there that must
not have a generated route gets it from the bundle: `expose("never")(TheModel)`
([persistence](./persistence.md), Choices). It does not move to `backend/models/` for that, and its fields
are not written twice.

Decorators of each kind of file: [decorators](./decorators.md).

## Order of work

1. Search: does a plugin already own this subject? Build on it. Does it have a settings model? A new
   option is a field there.
2. `shared/`: model or contract, errors, limits.
3. `backend/`: service with [persistence](./persistence.md), controller, bundle; tests.
4. `ui/`: transport and component (skill `harness-ui-components`); specs.
5. Wiring in `src/frontend`: registration, provider, i18n only. A settings section of a `HarnessPlugin` needs none (skill `harness-settings`).

## Before reporting done

Search the plugin for two declarations with the same fields (`class X`, `interface XView`, `type XDto`).
Keep the one in `shared/`.
