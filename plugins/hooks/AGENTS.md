# AGENTS.md - hooks

`@decaf-ts/harness-hooks`: Claude Code and Codex command hooks for the decaf
harness (v2 plugin, id `hooks`, off by default).

## Boundaries

- `src/shared/` holds pure, isomorphic contracts, settings validation, and the
  hook protocol (parse, matcher, codec, merge, substitution, tool names). It
  never imports `node:*` or Nest.
- `src/backend/` holds the three persisted models (`UserHookRecord`,
  `HookTrustRecord` and `HooksSettingsRecord`, all `@expose("never")`),
  `HooksSettingsService` (`harness-hooks-settings`), the sandboxed runner, the trust
  store, the source loader, `HookBridgeService`, `HookStore` (user and project managed hooks),
  the read-only import scan, and the `HooksController` REST surface.
- `src/ui/` holds `HooksPlugin` (`ui/shell`), the settings layout (`layout/`), its texts (`i18n/`), the Angular Hooks
  settings section and its transport. It
  imports only `../shared`, `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness-core/ui/shell`,
  `@decaf-ts/harness-core/ui/slots`, `@decaf-ts/for-angular` and the settings components of
  `@decaf-ts/harness-core/ui`, and never `../backend`.
- Do not import host internals. Use `@decaf-ts/integrations/plugins/sdk`,
  `@decaf-ts/ui-decorators/plugin`, and the host `BundleContext` services
  (`harness-subprocess`, `harness-redaction`, `harness-sandbox-policy`).
- Settings are one row (`harness_hooks_settings`), saved with
  `POST /hooks/settings` and applied at once. The plugin configuration is only
  the value while no row exists.
- Every registration is disposable through the host context.
- Failures are `BaseError` subclasses; never raw `Error`, never `console.*`.

## Security

- The hook process receives the command environment rule (every server
  variable except internal names and the configured command filter) plus valid
  passthrough names as explicit entries, built with `isolatedEnvironment` so
  withheld names are `undefined` tombstones over the runner's `process.env`
  spread; without both host builders it fails closed to the explicit entries
  with a tombstone per source name.
- Event data reaches a hook only as stdin JSON, never in the command string.
- One parser (`shared/protocol/parse.ts`) decides what a file runs and what the
  trust card lists.
- Project files run only while their sha256 equals the trusted one.
- The user files of Claude Code and Codex are import candidates, never sources.
- A managed hook is switched on only by a confirmed request.
- `/hooks/*` routes and the plugin config route answer 403 to non-local peers.

## Tests

Non-UI tests live in the repository root `tests/unit/plugins/hooks/**/*.test.ts`
and `tests/integration/plugins/hooks/**/*.test.ts`. Angular specs stay beside
their source in `src/ui/**/*.spec.ts`.
