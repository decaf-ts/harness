---
name: harness-provider
description: Contribute a native LLM provider, model list, and settings schema to the decaf harness. Use when adding provider ids, models, provider settings fields, base URLs, or a selectable provider service to a harness plugin.
---

# Harness LLM providers

Use this when a request adds or changes a model provider in the running harness.
A provider is a descriptor (`id`, `models`, settings) with a service: register it from the plugin bundle with
`registerLlmProvider` (section 3). The server publishes the descriptor (without the service and without secrets) on
`GET /plugins/ui-contributions` -> `llmProviders`.

The core ships only `mock` (and `custom`, the slot of the user's own address). Vendor providers are not built
in: a user registers an OpenAI-compatible endpoint in the providers settings, with no code. Write a plugin only for
what that cannot do.

Write it in the harness repository or install the package with `harness_plugins`: the creator console refuses
proposals that import `@decaf-ts/harness/llm`.

> Loading this skill does not grant permission to install or enable a plugin.
> Enabling runs code with process trust and access to LLM credentials.

## 1. Import surface

```ts
import type { BaseLlmService, LlmCore, LlmServiceConfig } from "@decaf-ts/harness/llm"; // types only
```

`@decaf-ts/harness` also exports the `llmProvider` decorator, which takes the options of section 2 (section 3 says
when it can be used).

## 2. Options

| Option | Required | Meaning |
|---|---|---|
| `id` | yes | Stable provider id (`^[a-z0-9][a-z0-9._-]*$`); unique per contribution |
| `models` | yes | Non-empty unique model ids |
| `defaultModel` | no | Must be one of `models` |
| `label` | no | Display name for settings |
| `baseUrl` | no | Default provider endpoint; config may override |
| `order` | no | Settings sort order; lower first |
| `settings` | no | `{ fields: LlmProviderSettingField[] }` published in the catalog; the web client draws no form from it today |

Settings field types: `string`, `number`, `boolean`, `select`, `secret`.
Use `secret` for keys. `envVar` only declares the variable: the host reads no value from it (it hides the name from
child processes), so the service reads it (section 3). Never put a key value in the manifest, skill, model, or a prompt.

| Field | Required | Meaning |
|---|---|---|
| `key` | yes | Config key; unique inside `fields` |
| `label` | yes | Display label |
| `type` | no | One of the five types above; default `string` |
| `required` | no | Settings validation |
| `default` | no | Initial value |
| `options` | no | `[{ value, label? }]` for `select` |
| `envVar` | no | Name of the variable the service reads; a declaration only |
| `placeholder`, `description` | no | UI hints |

## 3. Template: provider with settings

Import the types with `import type` only: the runtime module arrives in the bundle context as `llmCore`, so there
is one credential resolver. Register the descriptor and the service from the bundle.

```ts
// src/backend/notes-provider.ts
import type { BaseLlmService, LlmCore, LlmServiceConfig } from "@decaf-ts/harness/llm";

export const NOTES_PROVIDER_ID = "notes";
export const NOTES_MODELS = ["notes-mini", "notes-large"] as const;

export function createNotesLlmService(core: LlmCore): new () => BaseLlmService {
  return class NotesLlmService extends core.BaseLlmService {
    protected readonly providerId: string = NOTES_PROVIDER_ID;

    protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
      const resolved = core.resolveLlmConfig(NOTES_PROVIDER_ID, explicit);
      return {
        ...resolved,
        provider: NOTES_PROVIDER_ID,
        baseUrl: resolved.baseUrl || "https://llm.example/v1",
        // The host reads no value for `envVar`: the service does.
        apiKey: resolved.apiKey ?? process.env.NOTES_LLM_API_KEY,
        model: resolved.model || "notes-mini",
      };
    }

    protected createClient(config: LlmServiceConfig) {
      return new core.ChatCompletionsClient(config); // OpenAI-compatible transport
    }
  };
}
```

```ts
// in register(context) of the bundle
// The server context of the harness also carries these two.
const host = context as unknown as { llmCore?: LlmCore; registerLlmProvider?(contribution: object): () => void };
if (host.llmCore && host.registerLlmProvider) {
  context.effect(
    host.registerLlmProvider({
      kind: "llm-provider",
      id: NOTES_PROVIDER_ID,
      label: "Notes",
      models: [...NOTES_MODELS],
      defaultModel: "notes-mini",
      baseUrl: "https://llm.example/v1",
      settings: {
        fields: [{ key: "apiKey", label: "API key", type: "secret", required: true, envVar: "NOTES_LLM_API_KEY" }],
      },
      service: createNotesLlmService(host.llmCore),
    })
  );
}
```

The package manifest (`package.json#decaf.plugin`) must list `llm` in `capabilities` (`llm-provider` is accepted
as a shorthand alias). `@llmProvider` on an exported class registers the same descriptor without a bundle call,
only when `@decaf-ts/harness` resolves as a value import from the built plugin.

A metadata-only contribution is valid for listing models and settings; the provider becomes selectable only with a
`service` that implements `BaseLlmService`.

## 4. Key-sourcing rules

- Name in the descriptor, value in the environment: `settings.fields[].envVar` plus `type: "secret"` declare the
  variable, and `resolveConfig` reads it. A key variable alone lists no provider.
- `resolveLlmConfig` gives the explicit key, else the harness key when the provider and address are those of the
  environment; the service falls back to its own variable. The host never writes a key back or logs it.
  `harness_inspect` redacts secret-shaped config values.
- The catalog publishes `id`, `models`, `label`, `defaultModel`, `baseUrl`,
  `order`, `pluginId`, and `settings` only. Never `service`, never a key.
- Do not hard-code a key, token, or password in the skill example, plugin
  manifest, tests, or fixtures. Do not print one in a tool call.

## 5. Example prompt and result

Prompt: *"Add a Notes provider with two models and an API-key setting."*

Deliver `src/backend/notes-provider.ts` and the registration (section 3),
rebuild, install + enable. `GET /plugins/ui-contributions` gains:

```json
{ "llmProviders": [{
  "kind": "llm-provider", "id": "notes", "pluginId": "notes",
  "label": "Notes", "models": ["notes-mini", "notes-large"],
  "defaultModel": "notes-mini", "baseUrl": "https://llm.example/v1",
  "settings": { "fields": [
    { "key": "apiKey", "label": "API key", "type": "secret",
      "required": true, "envVar": "NOTES_LLM_API_KEY" }
  ] }
}] }
```

`LlmSelector.providers()` lists `notes`, `models("notes")` returns both models, and
`selectProvider("notes")` boots the service, which sends the key of `NOTES_LLM_API_KEY`. Disable removes the descriptor and restores the previous entry.

## 6. Verify cheaply

- `harness_inspect` -> plugin status (enabled, no error).
- `GET /plugins/ui-contributions` -> `llmProviders` contains the id and models,
  and no function/`service`/key leaks.
- `LlmSelector.providers()` / `models(id)` / `selectProvider(id)` for the live
  path (requires the service implementation).
- Disable the plugin and re-read the catalog: the id is gone.

## 7. Gotchas

- Duplicate `models` or a `defaultModel` outside `models` fails at decoration.
- Provider ids and model ids are global; namespace custom ids to avoid
  collisions with built-ins.
- Changing `apiVersion` or capabilities is an upgrade gate; keep `apiVersion: 2`.
- Keep provider code server-side (`src/backend/`); do not import it from
  `src/ui/`.

Token budget: sections 1-4 answer a provider addition; read 5-7 only to verify
or debug. Stay under ~1.2k tokens of skill context per provider.
