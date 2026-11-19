---
name: harness-plugin-creator
description: Use when authoring, registering, installing, enabling, or debugging a decaf harness plugin, bundle, tool, prompt section, skill provider, or plugin model. Explains the decaf.harness.plugin manifest, BundleContext extension points, the approval/guard contract, and the harness test layout. Loading it grants no permission to install or enable a plugin.
---

# Author a decaf harness plugin

A harness plugin is an npm package that declares a `decaf.harness.plugin`
manifest and exports one or more `HarnessBundle` objects. Bundles are the unit
of extension: tools, prompt sections, event listeners, skill providers, models,
and server surfaces. Enabling a plugin is process-level trust, so build and test
in a fixture workspace before enabling it in a live harness.

Loading this skill does not authorize changes. Install, remove, update, enable,
or disable a plugin only when the user asks for it; `harness_plugins` is
approval-gated for that reason.

## Package layout

```
my-harness-plugin/
  package.json
  tsconfig.json
  src/
    index.ts        # package entrypoint; re-exports
    bundle.ts       # export const bundle: HarnessBundle
    tools/          # model-facing tools (optional)
    services/       # @service("harness-<plugin>-…") classes (optional)
    models/         # decorated persisted models (optional)
    skills/         # bundled SKILL.md content (optional)
  skills/           # if the package ships skill files, include this directory in "files"
```

`package.json` must declare the manifest and export the bundle:

```json
{
  "name": "@scope/my-harness-plugin",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" },
    "./bundle": { "types": "./dist/bundle.d.ts", "default": "./dist/bundle.js" },
    "./package.json": "./package.json"
  },
  "files": ["dist", "skills"],
  "decaf": {
    "harness": {
      "plugin": {
        "bundles": ["./dist/bundle.js"]
      }
    }
  },
  "engines": { "node": ">=20.0.0" }
}
```

The loader resolves every entry in `decaf.harness.plugin.bundles` from the
plugin directory, imports the module, and registers each exported bundle. A
package without that manifest is ignored. An entry that does not export a
`HarnessBundle` fails activation with `PluginLoadError`.

## Bundle contract

```ts
import type { BundleContext, HarnessBundle } from "@decaf-ts/harness/plugins";

export const bundle: HarnessBundle = {
  name: "my-plugin",
  async register(ctx: BundleContext) {
    ctx.effect(ctx.tools.register(new MyTool(), ctx.context));
    ctx.effect(
      ctx.prompts.section(
        { name: "my-plugin:guidance", order: -800, text: "..." },
        ctx.context
      )
    );
  },
};

export const bundles = [bundle];
export default bundle;
```

Every registration must push its disposer through `ctx.effect(...)`. Disabling
the plugin unwinds effects in reverse order; an effect that is not collected
leaks into the next activation.

## BundleContext extension points

| Surface | Use |
|:--|:--|
| `ctx.tools.register(tool)` | Register a `Tool` subclass; the registry owns call identity, timing, guard decisions, and session persistence. |
| `ctx.prompts.section(...)` / `ctx.prompts.tools(...)` | Add ordered system-prompt text or tool schemas. |
| `ctx.skills.registerProvider(provider)` | Add a skill source; use `BundledSkillProvider` for static package content. |
| `ctx.bus.register(event, mode, handler)` | Listen to a harness event channel; modes are `emit`, `parallel`, `serial`, `waterfall`, `bail`. |
| `ctx.registerModel(model)` | Expose a decorated model through the active persistence adapter. |
| `ctx.registerController(controller)` | Add a Nest controller when the server surface permits it. |
| `ctx.enableSse()` | Mount the web SSE surface. |
| `ctx.sessions`, `ctx.agents`, `ctx.llm`, `ctx.registry` | Read the owning services; do not replace them. |
| `ctx.plugins` | Inspect plugin status; never enable/remove from a bundle. |

Use core `@service("harness-<plugin>-…")` for services, inject dependencies with
`@service(...)`, resolve `{ log, ctx }` through `logCtx(...)`, and throw
`BaseError` subclasses. Never throw a raw `Error` and never use `console.*`.

## Approval and guard contract

Tools declare `requiresApproval = true` when they mutate the host, the
workspace, another process, or the plugin trust boundary. The `tools/pre-execute`
bail channel then applies the configured guard mode:

- `auto` allows without prompting.
- `ask` calls the configured approval handler and fails closed with
  `APPROVAL_UNAVAILABLE` when none exists.
- `never` denies with `APPROVAL_REJECTED`.

Approval is a policy gate, not a sandbox. An enabled bundle still runs in the
harness process with the full service graph, environment, persistence root, and
network access. Install never activates a plugin: the boot allowlist and an
explicit `enable` are the only activation paths. Removing a plugin disables it
first so its effects are unwound, then deletes its package directory.

## Persisted models

Use `@table`, `@pk()` alone for the primary key, and `@prop()` unless validation
or persistence semantics justify `@column()`. Register the model through
`ctx.registerModel(model)` so the generated REST surface can see it. The
filesystem-adapter round-trip is the arbiter for fields that fail to persist.

## Testing layout

Harness tests never live inside the plugin package. The harness tree is
`tests/unit` and `tests/integration`, with `.test.ts` suffixes:

- Unit tests for pure helpers under `tests/unit/<area>/`.
- Integration tests that boot the loader against a real fixture package under
  `tests/integration/server/` or `tests/integration/core/`.
- Use the real RAM or filesystem adapter, not internal mocks.
- Report through `@decaf-ts/utils/tests` (`itReportsOnFailure`, `ReportExpect`)
  where the suite already follows that convention.
- A plugin install/remove round-trip should use a local fixture directory and
  no network; start from a temp root, install, enable, assert effects, disable,
  remove, and assert the directory is gone.

## Checklist before enabling

1. The package builds and its manifest resolves.
2. `harness_plugins list` shows the package as installed and disabled.
3. Tests cover registration and reverse unwinding with a real fixture.
4. The tool or bundle declares `requiresApproval` wherever it mutates.
5. The user has explicitly approved enabling process-level trust.
