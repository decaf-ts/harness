# AGENTS.md — `@decaf-ts/harness-files`

## Purpose

Harness-internal plugin package (`harness/plugins/files`) porting the
audit-required capability surface of upstream `dsh-at-file` 0.7.0 (SAA-2008
verdict: CLEAN). It lets the web composer reference workspace paths with
`@path` tokens while sending only the path and kind to the model — never file
content. It is loaded through `PluginLoaderService` from the
`decaf.harness.plugin` manifest and only when the package name is in the
plugin allowlist.

## Boundaries

- Owns the files plugin's services, settings model, controller, mention
  rewrite, bounded walker, config, and errors.
- Does not own the harness seams it consumes (`BundleContext`, `EventBus`,
  `ToolRegistry`, `SessionLogService`, the `agent/request` hook). The Angular
  surface lives in `for-angular/src/files` (`@decaf-ts/for-angular/files`).
- `harness/upstream/plugins/**` is reference-only. Never modify it, never
  import from it, and never reference `upstream/` from shipped code.
- Keep the upstream→decaf parity map in `../../PARITY.md` §4.1 current when
  this package changes.

## Security invariants (binding, from SAA-2008)

- The model receives existence-only `<workspace-reference path kind />`
  markers. Only `role: "user"` text is scanned, every attribute is XML-escaped,
  and tokens are confined to the configured workspace root.
- The workspace root comes from the server configuration. No client-supplied
  agent/workspace identity is trusted; a supplied `sessionId` must exist.
- Directory symlinks are indexed but not descended outside the canonical root
  (audit F-1). Regex file filters are length-capped and nested-quantifier
  patterns are rejected (audit F-2).
- No `eval`, no `new Function`, no schemastery, no network calls, no secret
  reads; schemas stay in code.

## Conventions

- Every service is a core `@service("harness-files-…")` class extending
  `Service`; every public method takes trailing contextual args and resolves
  `logCtx(...)`. No `console.*`.
- All failures are `BaseError` subclasses from `src/errors.ts`.
- Settings are one persisted singleton row (`FilesSettings`); `@pk()` alone for
  the id, `@prop()` otherwise, and every array-typed property also carries
  `@list(...)` whose accepted types match the elements — `@list([String, Object])`
  for `string | object` arrays. The fs adapter rejects array columns without
  `@list`, and `@list(() => Object)` alone rejects string entries.
- Config is `Environment.accumulate` under the `files` group.

## Testing

Test files never live under this package. The harness test tree is
`tests/unit` / `tests/integration` with `.test.ts` suffixes per
`common/enforce-test-layout`.
