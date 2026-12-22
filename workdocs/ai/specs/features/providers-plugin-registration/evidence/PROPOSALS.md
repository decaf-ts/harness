# Proposals: how the plugin owns the vendor adapters

Written by the planner itself (it runs as a subagent entry and starts none).

| | Shape | Cons |
| --- | --- | --- |
| P1 minimal | Keep the service classes in core; only the builtin registrations and defaults change | breaks owner item 3 |
| P2 boundary | Plugin imports core values statically from a new public subpath | does not resolve from a built plugin; where it did (install, cjs server with esm plugin) a second copy of core would split the credential resolver and environment state |
| P3 structural | Public subpath for types; the host passes its own module through the bundle context; the selector gains unlisted adapter registration and rebind | one more context key; adapters are built by a factory |

Probe: ESM import of `@decaf-ts/harness` and `/shared` from `plugins/hooks/dist/` -> `ERR_MODULE_NOT_FOUND`.
