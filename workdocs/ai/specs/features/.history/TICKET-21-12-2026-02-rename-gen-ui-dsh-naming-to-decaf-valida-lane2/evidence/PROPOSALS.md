# Proposals - tool alias and fence constant shapes

Planner note: this lane runs as one planner session with no subagent of its own; the planner wrote
the three proposals itself and judged them against the short rubric (right boundary, blast radius,
testability, smallest diff), per the playbook's "Fix proposals" rule.

## P1 - minimal and local: second `ValidateGenuiTool` instance in the gen-ui bundle

- Where it changes: `plugins/gen-ui/src/backend/tools/genui.tools.ts` (name constants and
  constructor name/description) and `plugins/gen-ui/src/backend/bundle.ts` (one extra
  `ctx.tools.register` inside the existing `if (settings.tools.validate)` block).
- Blast radius: plugin package only. Both names appear in `ToolRegistry.list()` (model tool
  schemas), `harness_inspect` and the plugin contribution catalogue for one release.
- Pros: smallest diff; both names share one `execute`; removal next release is one registration
  line and one constant; contribution catalogue records both surfaces through the existing
  `ctx.tools.register` wrapper; `genui.tools.validate` gate covers both.
- Cons: the model sees a deprecated alias in its tool schema for one release (description starts
  with `Deprecated alias of validate_decaf_ui; kept for one release.`).
- Risk: low; no core contract touched.

## P2 - at the boundary: core `ToolRegistry` alias support

- Where it changes: `src/core/tools/Tool.ts` (optional `aliases`/`hidden`), `ToolRegistry`
  `register`/`get`/`has`/`runOne`/`list`, plus unit tests; the genui bundle passes the alias.
- Blast radius: shared core code with every plugin and the prompt tool-schema provider; triggers
  the full suite gate.
- Pros: the alias can be hidden from `tools.list()`, so the model schema shows only
  `validate_decaf_ui`.
- Cons: a new core contract for one plugin living one release; more files and tests; removal
  later has to clean up the core API too.
- Risk: medium for the general registry; the alias name resolution has to cover `get`, `has`,
  `execute`, `ready`, and catalogue registration.

## P3 - structural: one shared naming module for plugin and renderer

- Where it changes: a shared constants module consumed by `plugins/gen-ui` and `src/ui/gen-ui`,
  replacing both `fence-language.ts` and the fence-label block of `src/ui/gen-ui/fence.ts`, plus
  a generic alias table for tool names.
- Blast radius: frontend renderer build and plugin package; adds a runtime dependency of
  `src/ui/gen-ui` on plugin code and crosses the repo's boundary that frontend imports only
  `@decaf-ts/harness/shared` / plugin shared entries from the app.
- Pros: one literal list for both sides; no duplication.
- Cons: the UI renderer is intentionally standalone (duplicated `fence.ts`, `schema.ts`, etc.);
  the ticket asks for one constant per side; larger blast radius for a rename.
- Risk: high vs the benefit; `n/a` shape change for a one-release tool alias.

## Decision

P1. The right boundary is the plugin bundle that owns the tool registration; the core registry
has no alias concept today and one consumer does not justify one. Blast radius stays inside the
gen-ui package, testability is direct (unit tool instance + integration boot), and the diff is
one constructor parameter and one registration.

`DECISION FLAGGED FOR REVIEW: P1 deprecated alias registered as a second ValidateGenuiTool instance (visible in tool schema and catalogue for one release) vs P2 core ToolRegistry alias API hiding it from the schema - one consumer, one release; removal next release is one registration line.`
