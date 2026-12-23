---
name: harness-provider
description: Contribute a native LLM provider, model list, and settings schema to the decaf harness with @llmProvider. Use when adding provider ids, models, provider settings fields, base URLs, or a selectable provider service to a harness plugin.
---

# Harness LLM providers

Use this when a request adds or changes a model provider in the running harness.
`@llmProvider` metadata **is** the registration: export the decorated class from
the plugin entry; loader v2 scans it, registers the descriptor with
`LlmSelector`, and publishes it (without the service and without secrets) on
`GET /plugins/ui-contributions` -> `llmProviders`.

`deepseek` and `mock` ship built in. `openai` ships as the first in-box
contributed provider.

> Loading this skill does not grant permission to install or enable a plugin.
> Enabling runs code with process trust and access to LLM credentials.

## 1. Import surface

```ts
import { llmProvider } from "@decaf-ts/harness";
```

The same package exports `collectLlmProviderContributions`,
`isLlmProviderDecorated`, and the descriptor/settings types. The decorator is
the only required import for a metadata/settings contribution.

## 2. Options

| Option | Required | Meaning |
|---|---|---|
| `id` | yes | Stable provider id (`^[a-z0-9][a-z0-9._-]*$`); unique per contribution |
| `models` | yes | Non-empty unique model ids |
| `defaultModel` | no | Must be one of `models` |
| `label` | no | Display name for settings |
| `baseUrl` | no | Default provider endpoint; config may override |
| `order` | no | Settings sort order; lower first |
| `settings` | no | `{ fields: LlmProviderSettingField[] }` rendered by the settings screen |

Settings field types: `string`, `number`, `boolean`, `select`, `secret`.
Use `secret` for keys; set `envVar` so the host can source the value without
persisting it. Never put a key value in the manifest, skill, model, or a prompt.

| Field | Required | Meaning |
|---|---|---|
| `key` | yes | Config key; unique inside `fields` |
| `label` | yes | Display label |
| `type` | no | One of the five types above; default `string` |
| `required` | no | Settings validation |
| `default` | no | Initial value |
| `options` | no | `[{ value, label? }]` for `select` |
| `envVar` | no | Environment variable that supplies the value |
| `placeholder`, `description` | no | UI hints |

## 3. Template: provider with settings

```ts
// src/backend/notes-provider.ts (first-party in-tree plugin)
import { llmProvider } from "@decaf-ts/harness";
// In-tree plugins import the base classes from the harness source tree.
// A published plugin imports the host's exported base class instead.
import {
  BaseLlmService,
  ChatCompletionsClient,
  resolveLlmConfig,
  type LlmServiceConfig,
} from "../../../../src/backend/core/llm/LlmService.js";

export const NOTES_PROVIDER_ID = "notes";
export const NOTES_MODELS = ["notes-mini", "notes-large"] as const;

@llmProvider({
  id: NOTES_PROVIDER_ID,
  label: "Notes",
  models: [...NOTES_MODELS],
  defaultModel: "notes-mini",
  baseUrl: "https://llm.example/v1",
  order: 100,
  settings: {
    fields: [
      {
        key: "baseUrl",
        label: "Base URL",
        type: "string",
        default: "https://llm.example/v1",
        envVar: "NOTES_LLM_BASE_URL",
      },
      {
        key: "apiKey",
        label: "API key",
        type: "secret",
        required: true,
        envVar: "NOTES_LLM_API_KEY",
      },
      {
        key: "model",
        label: "Model",
        type: "select",
        default: "notes-mini",
        options: NOTES_MODELS.map((model) => ({ value: model, label: model })),
      },
    ],
  },
})
export class NotesLlmService extends BaseLlmService {
  protected readonly providerId = NOTES_PROVIDER_ID;

  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    const resolved = resolveLlmConfig(NOTES_PROVIDER_ID, explicit);
    return {
      ...resolved,
      provider: NOTES_PROVIDER_ID,
      baseUrl: resolved.baseUrl || "https://llm.example/v1",
      model: resolved.model || "notes-mini",
    };
  }

  protected createClient(config: LlmServiceConfig) {
    return new ChatCompletionsClient(config); // OpenAI-compatible transport
  }
}
```

Export the class from the plugin entry (`src/index.ts`); the loader scan finds
it. The package manifest (`package.json#decaf.plugin`) must list `llm` in
`capabilities` for the scan to register it (`llm-provider` is accepted as a
shorthand alias). Nothing needs to call `registerLlmProvider` for the decorator
path.

A metadata-only contribution is valid for listing models/settings, but the
provider becomes selectable only when the decorated class implements the
harness LLM service contract (`BaseLlmService`). The decorator always attaches
the decorated class as `service`.

## 4. Key-sourcing rules

- Schema in code, value in the environment: `settings.fields[].envVar` plus
  `type: "secret"`. Aliases such as `OPENAI_API_KEY` follow the same rule.
- Precedence is explicit config > environment > settings default; the host
  never writes a key back or logs it. `harness_inspect` redacts secret-shaped
  config values.
- The catalog publishes `id`, `models`, `label`, `defaultModel`, `baseUrl`,
  `order`, `pluginId`, and `settings` only. Never `service`, never a key.
- Do not hard-code a key, token, or password in the skill example, plugin
  manifest, tests, or fixtures. Do not print one in a tool call.

## 5. Example prompt and result

Prompt: *"Add a Notes provider with two models and an API-key setting."*

Deliver `src/backend/notes-provider.ts` (section 3), import it from the entry,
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

With `NOTES_LLM_API_KEY` set, `LlmSelector.providers()` lists `notes`,
`models("notes")` returns both models, and `selectProvider("notes")` boots the
service. Disable removes the descriptor and restores the previous entry.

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
