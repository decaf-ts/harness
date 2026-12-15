[![Banner](../../workdocs/assets/decaf-logo.svg)](https://github.com/decaf-ts/harness)

# @decaf-ts/harness-providers

User-managed OpenAI-compatible LLM providers for the decaf harness: a `/providers` page, a persisted provider catalog, a REST controller, a lifecycle service, and an SSRF-guarded connection test

![Licence](https://img.shields.io/github/license/decaf-ts/harness.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/harness?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/harness?style=plastic)

[![Build & Test](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/harness/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/harness/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/harness.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/harness.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/harness.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/harness.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/harness.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/harness.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fharness%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/npm/v/%40decaf-ts%2Fharness-providers.svg)

Documentation [here](https://decaf-ts.github.io/harness/), Test results [here](https://decaf-ts.github.io/harness/workdocs/reports/html/test-report.html) and Coverage [here](https://decaf-ts.github.io/harness/workdocs/reports/coverage/lcov-report/index.html)


### Description

User-managed OpenAI-compatible LLM providers for the decaf harness: a
`/providers` page, a persisted provider catalog, a REST controller, a lifecycle
service, and an SSRF-guarded connection test.

The plugin lets an operator add, edit, test, select, and remove
OpenAI-compatible providers without changing environment configuration. Custom
providers are persisted as decaf models, registered with `LlmSelector` as
descriptors, and served by the generic `OpenAiCompatibleLlmService` when no
provider-specific service exists. The plugin never stores raw API keys: it
stores credential references and resolves them at call time.

## Activation

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest (`./lib/esm/index.js`, manifest id `providers`). Activation is
allowlist-only. The default `source` loading mode reads the built package from
`plugins/providers` in place, so no npm-workspace symlink is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-providers node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md).

While enabled the plugin contributes the `providers` capabilities (`panels`,
`models`, `services`, `controllers`, `events`, `llm`).

## What the plugin contributes

### Page

One `page` contribution:

| Field | Value |
|:--|:--|
| id | `providers` |
| path | `/providers` |
| title | Providers |
| component | `HarnessProvidersPage` |
| order | `20` |

The page is registered immediately by the bundle. It lists the combined
provider catalog, exposes the add/edit/test/set-default/remove flows, and reads
the budget/model view from the harness API.

### Backend

The backend module is imported dynamically only when the context exposes the
server registration surface, so a page-only host never loads Nest or the
service.

| Surface | Description |
|:--|:--|
| `HarnessProviderSettings` | Persisted `harness_provider_settings` row: one custom provider. |
| `HarnessProviderDefault` | Persisted `harness_provider_defaults` singleton row: the default provider/model. |
| `ProvidersController` | REST controller mounted at `/providers` while the plugin is enabled. |
| `ProvidersService` (`harness-providers`) | Decaf service that owns persistence, registration/unregistration, default-selection persistence, and the connection test. |
| Lifecycle events | `provider/added`, `provider/updated`, `provider/removed`, `provider/default-changed`, `provider/tested`, `provider/catalog-changed`. |
| LLM descriptors | Every enabled custom provider is registered with the selector and the contribution catalog; disabled rows are not registered. |

`GET /ai/providers` is not owned by this plugin. It remains the core combined
catalog read model: built-in providers are always listed, and enabled custom
providers appear there once the plugin registers them.

## API contract

All routes are mounted at `/providers` only while the plugin is enabled.
Handlers pass the decaf request context and never return resolved key material.

| Method | Path | Body | Response |
|:--|:--|:--|:--|
| `GET` | `/providers` | - | `ProviderSettingsView[]`, sorted by `order` then `id`. |
| `POST` | `/providers` | `ProviderWriteRequest` | The created `ProviderSettingsView`. |
| `GET` | `/providers/:id` | - | One `ProviderSettingsView`; unknown ids are `404`. |
| `PUT` | `/providers/:id` | `ProviderUpdateRequest` | The updated `ProviderSettingsView`. |
| `DELETE` | `/providers/:id` | - | `ProviderRemovalResult` (deleted flag and sessions pinned to removed models). |
| `PUT` | `/providers/:id/settings` | `{ values: Record<string, unknown> }` | The updated `ProviderSettingsView`. |
| `POST` | `/providers/:id/test` | - | Secret-safe `ProviderConnectionTestResult`. |
| `GET` | `/providers/default` | - | The persisted `ProviderDefaultView`, or an empty response when unset. |
| `PUT` | `/providers/default` | `{ provider: string; model?: string }` | The persisted `ProviderDefaultView`. |

`ProviderSettingsView` carries `id`, `label`, `baseUrl`, `models`,
`defaultModel`, `enabled`, optional `order`, optional `credentialRef`, and
`hasCredential` plus timestamps. `credentialRef` is the stored reference token,
never a resolved secret. The connection-test result carries `ok`, `providerId`,
`url`, optional `status`, `latencyMs`, optional `models` count, optional
`reason`, and optional `timedOut`.

Validation failures are `400` (`ProviderValidationError`), an unknown
user-managed provider is `404` (`ProviderNotFoundError`), a duplicate or
built-in id is `409` (`ProviderConflictError`), and an egress refusal is `403`
(`ProviderEgressError`). Built-in ids `deepseek` and `mock` cannot be
user-managed. A provider id must start with a letter and contain only lowercase
letters, digits, hyphens, or underscores (2-63 characters).

Base URLs must be `https`, must not embed credentials, and must not include a
query string or fragment.

## Persistence

The plugin owns two decaf models and persists them through the existing
`ModelService`/adapter stack; there is no separate migration or serialization
format:

| Model | Table | Contents |
|:--|:--|:--|
| `HarnessProviderSettings` | `harness_provider_settings` | One row per custom provider, keyed by provider id. |
| `HarnessProviderDefault` | `harness_provider_defaults` | The singleton default selection, keyed by id `default`. |

- Rows survive a restart. On `attach` the service replays every enabled row and
  re-registers it, then loads the persisted default through
  `LlmSelector.loadDefaultSelection()`.
- `PUT /providers/default` validates the requested provider/model against the
  registered catalog before saving, so a persisted default can never point at
  an unavailable provider or model. An invalid persisted default is left unset
  on boot rather than failing startup.
- Removing or disabling a provider that is the current default clears the
  default; editing a provider so it no longer offers the default model does the
  same.
- The default selection is stored once; per-session provider overrides never
  write this row.

## Secret policy

Only credential references are persisted:

- `${credential:NAME}` tokens are stored as-is.
- `secretRef:NAME` input is normalized to `${credential:NAME}` before storage.
- Any other non-empty credential value is rejected with `400`; raw API key
  material is never written to a row, event, view, transcript, or log.

The settings form uses the same rule: an empty `apiKey` clears the reference, a
`${credential:NAME}` token stores it, and a raw key is rejected with `400`.
Resolution happens at call time through the scoped credentials surface (the
harness effective bindings / LLM credential resolver), and the resolved value
is confined to the outbound LLM or connection-test request. At chat time the
provider's own credential binding is preserved and enforced: a binding that
names a provider may only be resolved by that provider, and a mismatch fails
closed (`BINDING_INVALID`) instead of borrowing another provider's key, while a
binding without a provider stays usable across providers. The catalog, API
views, events, and logs expose only the reference token and a
`hasCredential` boolean.

## Connection-test egress policy

`POST /providers/:id/test` calls only the stored provider base URL plus the
derived `/models` path; a caller can never supply an arbitrary URL.

- `https` only; embedded credentials, query strings, and fragments are rejected
  before any request.
- Redirects are refused (`maxRedirects: 0`), so no other host is reached.
- The timeout is bounded to 8 seconds (`PROVIDER_TEST_TIMEOUT_MS`), with a
  1-second floor for an explicit `timeoutMs`.
- Private, loopback, link-local, and metadata targets are blocked by the
  central `@decaf-ts/integrations/web` egress policy.
- A local development endpoint can be allowed by hostname with the
  comma-separated operator setting `HARNESS__PROVIDERS__ALLOWED_HOSTS`. A
  provider request can never widen this allowlist.
- The request uses `GET`, sends `accept: application/json`, and adds
  `authorization: Bearer <resolved key>` only when a credential reference is
  configured.
- The result names status, latency, and a bounded reason; it never returns the
  key value or a raw provider response body.

## Disabled behavior

Disabling or uninstalling the plugin unwinds every registered effect:

- the `/providers` page contribution is removed;
- the `/providers` controller is unmounted, so its routes answer `404`;
- the service detaches, every custom provider descriptor and override is
  removed from `LlmSelector` and the catalog, and the default-selection store
  is detached;
- persisted rows are retained.

Re-enabling the plugin re-registers the page and controller, replays the
persisted provider rows, and reloads the persisted default. Because the rows
were never deleted, the custom providers and the default selection come back
unchanged.

## Examples

Add a provider with a credential reference:

```bash
curl -sS -X POST http://localhost:3000/providers \
  -H 'content-type: application/json' \
  -d '{
    "id": "my-openai",
    "label": "My OpenAI-compatible provider",
    "baseUrl": "https://api.example.com/v1",
    "models": ["gpt-4o-mini", "gpt-4o"],
    "defaultModel": "gpt-4o-mini",
    "credentialRef": "${credential:MY_OPENAI_KEY}"
  }'
```

Edit a provider (only the supplied fields change):

```bash
curl -sS -X PUT http://localhost:3000/providers/my-openai \
  -H 'content-type: application/json' \
  -d '{
    "label": "Primary OpenAI-compatible provider",
    "models": ["gpt-4o-mini", "gpt-4o", "o4-mini"],
    "defaultModel": "gpt-4o-mini",
    "enabled": true
  }'
```

Save the settings form (the path id wins over any `providerId` in the body):

```bash
curl -sS -X PUT http://localhost:3000/providers/my-openai/settings \
  -H 'content-type: application/json' \
  -d '{
    "values": {
      "model": "gpt-4o",
      "apiKey": "${credential:MY_OPENAI_KEY}"
    }
  }'
```

Run the SSRF-guarded connection test:

```bash
curl -sS -X POST http://localhost:3000/providers/my-openai/test
```

Set the persisted default (omit `model` to use the provider default):

```bash
curl -sS -X PUT http://localhost:3000/providers/default \
  -H 'content-type: application/json' \
  -d '{ "provider": "my-openai", "model": "gpt-4o-mini" }'
```

Read the default and the combined catalog:

```bash
curl -sS http://localhost:3000/providers/default
curl -sS http://localhost:3000/ai/providers
```

Remove the provider:

```bash
curl -sS -X DELETE http://localhost:3000/providers/my-openai
```

To test a localhost development endpoint, start the server with the host
allowlisted:

```bash
HARNESS__PROVIDERS__ALLOWED_HOSTS=localhost,127.0.0.1 node bin/harness.cjs web
```

## Verification

```bash
cd plugins/providers
npx tsc -p tsconfig.json --noEmit
npx eslint .

cd ../..
npm run lint
```


### How to Use

`@decaf-ts/harness-providers` is a `plugins/*` npm-workspace package. Build it,
then allowlist it when booting the harness. The default `source` loading mode
reads the built package from its own folder in place, so no npm-workspace
symlink is required:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-providers node bin/harness.cjs web
```

`PLUGINS__MODE=npm` switches the loader to npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md) for what every first-party
plugin contributes.

See the [harness usage guide](../../workdocs/5-HowToUse.md) for configuration,
HTTP surface, and the full plugin lifecycle.


### Related

[![Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=harness)](https://github.com/decaf-ts/harness)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/TiagoVenceslau/)



#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions, please [create a new issue](https://github.com/decaf-ts/harness/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](../../workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](../../workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE.md).

By developers, for developers...
