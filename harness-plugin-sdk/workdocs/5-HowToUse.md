### How to Use

`@decaf-ts/harness-plugin-sdk` is the authoring SDK for harness plugins. It
re-exports the generic plugin SDK from `@decaf-ts/integrations/plugins/sdk`
(itself built on `@decaf-ts/ui-decorators/plugin`) and adds the harness bundled
skill provider, the harness `BundleContext` test mock, and harness assertions.

```bash
npm install @decaf-ts/harness-plugin-sdk
```

#### Package entry points

| Subpath | Exposes |
|:--|:--|
| `@decaf-ts/harness-plugin-sdk` (`.`) | The generic SDK re-export (`definePlugin`, `defineBundle`, `registerContributions`, decorators, contribution helpers) plus the bundled skill provider, secret redaction, mock context, and assertions |
| `@decaf-ts/harness-plugin-sdk/skills` | `BundledSkillProvider`, `createBundledSkillProvider`, `BUNDLED_SKILL_NAME_PATTERN`, and their types |
| `@decaf-ts/harness-plugin-sdk/testing` | `createMockBundleContext`, `assertBundleContext`, `assertBundleServiceCall`, `assertBundleServiceCallCount`, `assertNoBundleServiceCall`, generic mock/run helpers (`createMockPluginContext`, `runPlugin`, `runBundle`), and generic contribution assertions |
| `@decaf-ts/harness-plugin-sdk/shared` | Contribution models, catalog helpers, approval-access helpers, redaction, and webhook-path helpers |
| `@decaf-ts/harness-plugin-sdk/webhook-path` | `WEBHOOK_PATH_PREFIX`, `WEBHOOK_PATH_PATTERN`, `webhookPathSegment` |
| `@decaf-ts/harness-plugin-sdk/backend` | Backend plugin types and contribution/manifest guards |

#### Authoring a plugin

Declare a v2 manifest in `package.json`:

```json
{
  "name": "@acme/harness-notes",
  "version": "1.0.0",
  "type": "module",
  "main": "./lib/esm/index.js",
  "decaf": {
    "plugin": {
      "apiVersion": 2,
      "id": "notes",
      "capabilities": ["panels", "tools"],
      "entry": "./lib/esm/index.js"
    }
  }
}
```

Export decorated contributions and/or a bundle from the entry module. This is a
working shape (the harness loader scans the entry for decorator metadata, plugin
definitions, and `{ name, register }` bundles):

```ts
import { defineBundle } from "@decaf-ts/harness-plugin-sdk";
import type { PluginContext } from "@decaf-ts/ui-decorators/plugin";
import { NotesPanel } from "./notes-panel.model.js";

interface HarnessBundleContext extends PluginContext {
  tools: { register(tool: unknown): () => void };
}

export const notesBundle = defineBundle({
  name: "notes",
  contributions: [NotesPanel],
  register(context) {
    const ctx = context as HarnessBundleContext;
    ctx.effect(ctx.tools.register({ name: "notes_search" }));
  },
});
```

For a plugin defined from decorator metadata plus optional wiring, use
`definePlugin({ id, contributions, setup })`. `definePlugin` requires an `id`
(or a `manifest` with `decaf.plugin.id`), scans the `contributions` sources, and
runs the optional `setup` last. Decorator metadata remains the authoritative
registration path; the imperative `register`/`setup` hook is for wiring that has
no decorator.

#### Packaging skills with a plugin

`BundledSkillProvider` exposes read-only markdown skills from one or more roots.
A skill is either `<name>/SKILL.md` or a flat `<name>.md`; names must be
kebab-case (`notes-guide`), and frontmatter may supply `name` and `description`.
Earlier roots win per skill name; `rank` defaults to `250` and `layers` to
`["custom"]`.

```ts
import { createBundledSkillProvider } from "@decaf-ts/harness-plugin-sdk/skills";

const provider = createBundledSkillProvider({
  name: "notes-skills",
  description: "Skills shipped with @acme/harness-notes",
  root: new URL("../skills", import.meta.url).pathname,
  layers: ["custom"],
  rank: 250,
  include: ["notes-guide"], // optional: exact names, RegExp, array, or predicate
});

const candidates = await provider.discover();
const loaded = await provider.load("notes-guide");
```

Register the provider from the plugin's `register` hook through the harness
context's `skills.registerProvider`, wrapped in `context.effect(...)` so it is
removed when the plugin is disabled.

#### Testing a harness bundle

`createMockBundleContext` returns a recording mock with `tools`, `prompts`,
`skills`, `agents`, and `llm` service proxies, `calls` (every recorded service
call), and harness contribution helpers. Assertions throw `PluginError` with a
readable message when a call is missing or unexpected:

```ts
import { runBundle } from "@decaf-ts/harness-plugin-sdk/testing";
import {
  assertBundleContext,
  assertBundleServiceCall,
  assertBundleServiceCallCount,
  createMockBundleContext,
} from "@decaf-ts/harness-plugin-sdk/testing";
import { notesBundle } from "../src/index.js";

const context = createMockBundleContext({ pluginId: "notes" });
assertBundleContext(context);

await runBundle(notesBundle, context);

const call = assertBundleServiceCall(context, "tools", "register");
assertBundleServiceCallCount(context, "tools", "register", 1);
```

Use `createMockBundleContext({ services: { tools: { register: yourFake } } })`
to override specific service methods while keeping the call log. For a bundle
that registers a model or contribution, use the mock's `registerModel`,
`registerPanel`, `registerPage`, `registerFlowStep`, `registerTheme`, and
`registerLocaleNamespace` helpers together with the generic
`assertContribution`/`assertCatalogContains` assertions re-exported from
`@decaf-ts/harness-plugin-sdk/testing`.

#### Error handling

Invalid input (missing plugin id, missing provider name or root, unreadable skill
root, unknown contribution kind) throws `PluginError` from
`@decaf-ts/ui-decorators/plugin`; the SDK does not define a second error type.
Call `context.disposeAll()` (or the disposer returned by `runBundle`) in test
teardown to unwind effects.

See [plugin development](../../workdocs/plugin-development.md) and the
[harness usage guide](../../workdocs/5-HowToUse.md) for the full plugin
lifecycle, manifest fields, capability list, and the shipped plugin catalog.

#### FAQ

- **`definePlugin` throws "requires an id or a manifest"?** Pass `id` directly
  or a `manifest` object/JSON string containing `decaf.plugin.id`.
- **Why is my skill missing from `discover()`?** Names must match
  `^[a-z0-9]+(?:-[a-z0-9]+)*$`; the root must contain `<name>/SKILL.md` or
  `<name>.md`; symlinked entries are skipped unless `followSymlinks: true`; and
  `include` filters candidates.
- **Why isn't my `tools.register()` call visible?** The harness mock records only
  calls made on `context.tools`, `prompts`, `skills`, `agents`, or `llm` (plus
  the direct `registerModel`/`registerPanel`/... helpers); check `context.calls`
  or use `assertBundleServiceCall(context, service, method)`.
- **Do I need `@decaf-ts/harness` installed for type-only context types?** No
  runtime dependency is needed; the SDK never imports the harness runtime.
  Plugin packages typically add `@decaf-ts/harness` as a dev-only type
  dependency when they want the full `BundleContext` type.
