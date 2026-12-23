# AGENTS.md - providers

`@decaf-ts/harness-providers`: the AI providers of the user (v2 plugin, id `providers`, on by default).

## Boundaries

- `src/shared/` holds the models (`CustomProvider`, `CustomProviderModel`, `ProviderDefault`), the
  contracts and the address rule. One model per thing: the form, the row and the server use the same class.
- `src/backend/` holds `ProvidersService`, `ProvidersController`, the connection test with the model
  listing, and the adapter. Core arrives as `BundleContext.llmCore`; `@decaf-ts/harness/llm` is imported with
  `import type` only, because a value import does not resolve from the built plugin.
- `src/ui/` holds the settings layout: `layout/` (the model with its two parts), `handlers/` (the form),
  `components/` (list, models, picker), `services/`, `transport/`. It never imports `../backend`.
- The requests about providers live once, in `src/ui/transport`. `src/ui/shell.ts`
  (`@decaf-ts/harness-providers/ui/shell`) is what the application loads at start: no component in it. The
  application answers the core contract `HARNESS_PROVIDERS_API` with it
  (`src/frontend/src/app/plugins/providers-chat.provider.ts`); `src/ui` never imports this plugin.
- No vendor code: no address, model, key name or adapter of a vendor. One adapter by protocol.

## Rules

- A provider is listed because it has an enabled row with an enabled model. An adapter lists nothing.
- The order of `models` is the preference: the server sets `defaultModel` to the first enabled one.
- A save calls the provider only when the address, protocol or key changes.
- Screen parts are built with the settings components (`@decaf-ts/harness-settings/ui`) and library buttons
  and inputs; a `theme.ts` holds only what no component gives. Default values are `DEFAULT_CUSTOM_PROVIDER`.
- The base URL goes through `providerAddress` (`src/shared/address.ts`) in the form and in the server.
- A key goes to the secret store; the row holds the reference and no view carries the key. The stored key
  is sent only to the stored address.
- A new protocol: its adapter, then `disabled` leaves its entry in `PROVIDER_PROTOCOLS`.

## Tests

`tests/unit/**/*.test.ts` here, the built server in
`tests/integration/server/providers-registration.test.ts` of the repository, and the screen in
`src/ui/layout/ProvidersLayoutModel.spec.ts`. No test reaches a real provider.
