# AGENTS.md - providers

`@decaf-ts/harness-providers`: the AI providers of the user (v2 plugin, id `providers`, on by default).

## Boundaries

- `src/shared/` holds the models (`CustomProvider`, `CustomProviderModel`, `ProviderDefault`), the
  contracts and the address rule. One model per thing: the form, the row and the server use the same class.
- `src/backend/` holds `ProvidersService`, `ProvidersController`, the connection test with the model
  listing, and the adapter. Core arrives as `BundleContext.llmCore`; `@decaf-ts/harness/llm` is imported with
  `import type` only, because a value import does not resolve from the built plugin.
- `src/ui/` holds the settings layout: `layout/` (the model of the screen), `handlers/` (the form),
  `components/` (list: the providers as tabs; pane: header and notices of the selected one; models: the models
  and their window), `services/`, `transport/`. It never imports `../backend`.
- The requests about providers live once, in `src/ui/transport`. `src/ui/shell.ts`
  (`@decaf-ts/harness-providers/ui/shell`) is what the application loads at start: no component in it.
  `ProvidersPlugin` (`src/ui/plugin.ts`, a `HarnessPlugin`) declares the settings section and the texts of
  `src/ui/i18n`, and `provideHarnessProviders()` answers the core contract `HARNESS_PROVIDERS_API`; the core
  `src/ui` never imports this plugin. `DcfHarnessProvidersService` is `providedIn: "root"`: the settings page
  draws the section outside the injector of the plugin.
- No vendor code: no address, model, key name or adapter of a vendor. One adapter by protocol.

## Rules

- A provider is listed because it has an enabled row with an enabled model. An adapter lists nothing. A row may have no model:
  it is stored and registers nothing.
- **The database wins.** A stored provider with the address of the environment one (`HARNESS__LLM__*`), on
  or off, replaces it: the environment provider is not listed, and a stored default, last used model or
  session that names it reads as the stored one, with nothing rewritten. The plugin tells the selector each
  address (`setStoredAddress`).
- The order of `models` is the preference: the server sets `defaultModel` to the first enabled one.
- A save calls the provider only when the address, protocol or key changes.
- Forms are models drawn by the library `ngx-decaf-crud-form`; a `theme.ts` holds only what no component gives. Default values are `DEFAULT_CUSTOM_PROVIDER`.
- There is no save button: every change is a patch of `DcfHarnessProvidersService`, sent through the one save
  queue of the settings (`DcfHarnessSettingsSaveQueueService` of the core plugin).
- The base URL goes through `providerAddress` (`src/shared/address.ts`) in the form and in the server.
  `http` and `https` are accepted on any host; no scheme means `https`. A row stores `scheme` and the rest
  (`baseUrl`) apart; requests, views and the form carry the whole URL, composed by `composeProviderAddress`.
- The connection test, model listing and model test reach a provider on this machine or the local network.
  Link-local and cloud metadata addresses stay refused (`connection-test.ts`; the shared egress policy is unchanged).
- A key goes to the secret store; the row holds the reference and no view carries the key. The stored key
  is sent only to the stored address.
- A new protocol: its adapter, then `disabled` leaves its entry in `PROVIDER_PROTOCOLS`.

## Tests

`tests/unit/**/*.test.ts` here, the built server in
`tests/integration/server/providers-registration.test.ts` of the repository, and the screen in
`src/ui/layout/ProvidersLayoutModel.spec.ts`. No test reaches a real provider.
