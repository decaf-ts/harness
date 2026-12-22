# Hooks parity — fix round 1 report

Commit: `2e7bd43d` (code, tests, README updates, REVIEW.md) plus this report.
Scratch copy: own `mktemp -d` under `/tmp/claude-1000/s/495706334736/scratchpad`, with its own ports/home/mock LLM and `node_modules` symlinked there; deleted with `node_modules/.bin/rimraf` after the run. No persistent server was left running.

## Findings

1. **Catalogue description fallback (already fixed by `283d8f01`)**
   - Removed the invented descriptions in `context.ts` and the fallback test (committed in `283d8f01`); added a regression test in `tests/unit/plugins/contribution-surfaces.test.ts` asserting event handlers/routes without metadata have no description.
   - Added explicit descriptions to all six hooks event handlers and the webhook route (plus existing controller descriptions).
   - `tests/integration/server/p9m-catalogue-live.test.ts` and `tests/unit/server/plugin-detail-catalogue.test.ts` pass in scratch (3 + 9 tests in their suites).
   - Negative proof: removing the first `agent/created` metadata description from the built scratch plugin made `p9m-catalogue-live` fail with `@decaf-ts/harness-hooks event-handler:agent/created:emit still has the placeholder description` (exit 1). Restored plugin dist then reran the test: pass.

2. **Blocker — model tool changing local-only plugin state**
   - Added manifest property `localUserOnly` (`src/plugins/types.ts`, parsed by `PluginLoaderService.readPackage`) and set `"localUserOnly": true` in `plugins/hooks/package.json` and `plugins/webhook/package.json`. No hard-coded package names remain in the core guard.
   - Added `PluginLoaderService.manifestForTarget(target)` (installed name/id, path owner, local package.json, npm spec name). `HarnessPluginsTool` now refuses every mutating action (`enable`, `disable`, `install`, `update`, `remove`, `update_config`) for a `localUserOnly` target with `HarnessError` 403 `PluginLocalOnlyError` and a clear message; `list` remains allowed.
   - `PluginsController.updateConfig` now uses the same manifest property for its non-local-peer 403 instead of the old hooks package-name constants.
   - Tests-first: new fixture tests failed before the fix (`manifestForTarget`/refusal assertions); after the fix `tests/unit/plugins/harness-plugins.test.ts` passes, including refusal with a local source path as `install` target, and `tests/integration/plugins/hooks/hooks-remote.test.ts` C26 passes with a new remote webhook config 403 assertion.

3. **`additionalContext` cap after joins**
   - `mergeHookOutputs` now re-caps joined contexts at `MAX_ADDITIONAL_CONTEXT_CHARS` (10 000).
   - `HookBridgeService` re-caps codex plain stdout and the pre-step pending-context join (`\n\n`) before appending/posting the developer message.
   - Tests-first: unit `C29 merged context stays capped after the join` failed (12 001 vs 10 000) and integration `C29 codex plain stdout and joined contexts stay capped` failed (20 000 vs 10 000). Both pass after the fix, including C29 original caps test.

4. **Public webhook ingress predicate**
   - `isWebhookIngressRequest` now accepts only the exact raw lowercase `POST /webhooks/github/<segment>` path: no upper-case path, no trailing slash, no query/fragment, no `%` escapes, no `.`/`..`/slash/backslash/NUL in the segment; doc comment corrected.
   - Tests-first: new C39 assertions in `webhook-auth.test.ts` failed with `Expected 401, Received 202` for `/WEBHOOKS/github/primary`; pass after fix (`upper`/`trailing` both 401 without bearer; exact signed request still 202).

5. **Redacted value in Webhooks settings**
   - Added manifest config metadata `redactExempt` (`plugins/webhook/package.json`: `["secretEnv"]`), parsed into the manifest and used by `PluginLoaderService.toStatus` with `redactHarnessConfig(value, exemptKeys)`. Other sensitive keys remain redacted (unit test verifies `apiKey` is `***redacted***` while `secretEnv` is visible; integration C35 checks `GET /plugins` current `secretEnv`).
   - `normalizeWebhookSettings` treats the redaction marker as absent for every field (fallback defaults), so a redacted value never reaches a form input and is never posted back. Component test with an off-state redacted config failed before the fix (`***redacted***` shown / Save blocked) and passes after, asserting the saved config can be submitted and never contains the marker.

## Notes applied

- `HookTrustStore.ensureLoaded` now shares one in-flight load promise and sets `loaded` only after the read finishes (no concurrent empty-map race).
- `WebhookHttpError` now extends the plugin's `WebhookError` (`BaseError` hierarchy) with status passed as code.

## What stays open because the model has an unsandboxed shell (also in both READMEs)

- Direct file writes by that shell to the harness plugin config store, the hook trust store and user hook source files under `HARNESS__HOME` (including `~/.claude/...`). `fs_write` remains workspace-confined; an unsandboxed `shell` is not.
- Loopback HTTP calls from that shell to plugin config/enable/disable/settings routes when the server has no `HARNESS__AUTH__TOKEN` configured, because the peer-address check cannot distinguish the model shell from the owner's browser.
- With `HARNESS__AUTH__TOKEN` and a sandboxed shell these paths are closed by the existing auth guard and sandbox; the plugin/spec itself cannot distinguish two processes of the same local user.

## Flagged decisions

- **Refusing `disable` and `remove` too** for `localUserOnly` plugins from `harness_plugins` (not just the required `enable`/`install`/`update`/`update_config`): disabling or removing hook enforcement is the same local-user-only trust change; reversible flag on the manifest.
- **Generic error name** in `PluginsController.updateConfig`: `PluginSettingsForbiddenError` replaces `HookSettingsForbiddenError` (message still says "local machine", existing C26 assertions pass).
- **Local source path install** refusal works by reading the target package's `package.json` when it is not yet an installed plugin; spec-name targets resolve through the loader's existing spec name parser.
- **Exact webhook path** rejects query strings and fragments too (stricter than the previous canonicalizer); exact webhook deliveries and existing C32/C33/C39 requests have no query/fragment.

## Verification commands (scratch copy)

- `npx tsc -p tsconfig.json --noEmit`; plugin hooks/webhook `tsc --noEmit`: exit 0.
- `npx eslint src plugins tests`: exit 0 (1 pre-existing unrelated warning in `src/ui/gen-ui/schedule-data.ts`).
- Unit affected suites: 6 suites, 47 tests passed.
- Integration affected suites (`hooks-bridge`, `hooks-remote`, `hooks-routes`, `webhook-auth`, `webhook`): 5 suites, 26 tests passed.
- Catalogue proofs (`p9m-catalogue-live`, `plugin-detail-catalogue`, `contribution-surfaces`): 3 suites, 24 tests passed; restored p9m rerun 3/3 passed.
- Webhook component spec: 4/4 passed.
- Negative p9m proof: 1 failed test (`still has the placeholder description`), then restored to pass.

STATUS: DONE
