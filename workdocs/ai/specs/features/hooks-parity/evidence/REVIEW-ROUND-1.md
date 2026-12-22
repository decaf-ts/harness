# Hooks parity — review, round 1

Scope: incremental commits `283d8f01`, `38a2a889`, `2e7bd43d` (plus `feb60b0b` report). Head tested: `feb60b0b`, scratch copy with isolated HOME/HARNESS__HOME, mock LLM, linked `node_modules`.

## Rerun of round-1 findings (all closed)

- **Catalogue fallback**: `context.ts` fallback removed; explicit descriptions on the six hooks event handlers (`HookBridgeService.ts:304-360`) and the webhook route (`plugins/webhook/src/backend/bundle.ts:114-120`); regression test `contribution-surfaces.test.ts:285-300` asserts no invented description; `p9m-catalogue-live` 3/3, `plugin-detail-catalogue` 9/9.
- **Model tool boundary**: `localUserOnly` in both manifests; `HarnessPluginsTool` refuses every mutating action; twice-checked targets (`hooks`, package name, `pkg@ver`, `plugins/hooks`, `file:plugins/hooks`, absolute path) all return `PluginLocalOnlyError` 403 for `update_config`, `enable`, `disable`, `install`, `update`, `remove`; model turn refused (`marker:false`); non-localUserOnly fixture still installs, updates config, enables, disables and removes through the tool; a dependent fixture declaring `dependsOn @decaf-ts/harness-hooks` refuses to enable with unmet dependency and leaves hooks disabled (`R1_DEPENDENCY`).
- **10 000 cap**: codex plain stdout prompt (event and request 10 000), SessionStart+UserPromptSubmit join (10 000) and PostToolUse (10 000); `anyEventOver10k:false` (`R1_CAP`).
- **Webhook route variants**: exact 202; upper-case path, trailing slash, query, fragment, `%`, `..`, `.`, double slash, GET and bad signature all 401 (`R1_WEBHOOK` first keys).
- **Webhooks form off after save**: `GET /plugins` shows `secretEnv: "DEPLOY_HOOK_SECRET"` while the plugin is disabled (`R1_WEBHOOK_OFF`); component spec for the redacted marker passes (15 FE tests).
- **Notes**: `HookTrustStore.ensureLoaded` race fixed; `WebhookHttpError` extends `WebhookError`.

## Owner screens and open paths

- Owner local HTTP config/enable routes still work (hooks 201/200/200, webhook 201/200) while remote peers get 403 (`R1_OWNER`).
- Open paths are stated honestly: `fs_write` to `../outside-write.txt` is 403 workspace-confined; the unsandboxed `shell` writes `HARNESS__HOME/hooks-trust.json` and, on a no-token loopback server, POSTs the hooks config route (`STATUS=201`, `configEnabled:true`) (`R1_OPEN`, `R1_LOOPBACK`). READMEs list both. Shell env excludes the auth token; token + sandbox closes them.

## Gates (scratch `feb60b0b`)

- `tsc` root/hooks/webhook: exit 0; both plugin builds and root build: exit 0.
- Unit: 10 suites, 56 tests passed (`hooks`, `webhook`, `turn-stop-decision`, `harness-plugins`, `wp9-config`, `contribution-surfaces`, `plugin-detail-catalogue`).
- Integration: 8 suites, 31 tests passed (`hooks-*` 5, `webhook-*` 2, `p9m-catalogue-live` 3; p9m needed a scratch-only `node_modules/@decaf-ts/harness-open-with` link because the repo `node_modules` lacks it).
- FE: 4 files, 15 tests passed.

## Refusing finding

1. **Major — an uppercase configured webhook path is accepted by settings but cannot receive deliveries; bearer requests to it hang**
   - `WEBHOOK_PATH_PATTERN` and the manifest schema accept `[A-Za-z0-9._-]+` (probe: config save `/webhooks/github/MyHook` → 201), but `isWebhookIngressRequest` (`src/plugins/PluginHttpRegistry.ts:67-98`) requires the lowercase segment `WEBHOOK_INGRESS_SEGMENT = /^[a-z0-9._-]+$/` and exact lowercase prefix. A GitHub delivery to the configured uppercase path skips the ingress exemption: no bearer → 401 (`upperConfigured: 401`); with a bearer (or on a no-token loopback server) the body parser consumes the stream and the dynamic route reaches `GithubWebhookController.readBoundedBody`, which waits for an `end` already emitted and hangs (`upperConfiguredWithBearer: {"status":-1,"timedOut":true}`, 3 s probe timeout). Before this round the canonicalizer lowercased the path, so this path worked.
   - Proof command: `TMPDIR=<scratch-tmp> NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" ./node_modules/.bin/jest tests/integration/plugins/hooks/zz-r1-probe.test.ts --runInBand -t "PROBE webhook variants"` → `R1_WEBHOOK {"upperConfigSave":201,"upperConfigured":{"status":401,...},"upperConfiguredWithBearer":{"status":-1,"body":"","timedOut":true},"lowerConfigured":202}`.
   - Required: a path the schema/UI accepts (e.g. uppercase segment) must be treated as the ingress route and answer 202 for a signed delivery without a bearer; `readBoundedBody` must not wait on an ended request stream (and the predicate's comment "matching the webhook plugin's path rule" is currently false).

## Notes

- Flagged decisions in `ROUND-1-REPORT.md`: refusing `disable`/`remove` (sound, security-positive); generic `PluginSettingsForbiddenError` name (sound, C26 passes); local-path install refusal via package.json read (sound, verified); rejecting query/fragment in the ingress predicate (sound, but the same predicate's lowercase-only segment vs the validator's `A-Za-z` is the finding above).
- `POST /plugins/:id/enable|disable` remain reachable by a non-local holder of `HARNESS__AUTH__TOKEN` even for `localUserOnly` plugins; config route, hooks/webhook settings routes and `harness_plugins` are guarded. Note only (token is an admin credential; not in AC 25).
- p9m failing in scratch was a missing `node_modules/@decaf-ts/harness-open-with` link in the checkout, not product code; passed after linking/building in scratch.
- Documentation fixes: none. Documented symbols: none added by reviewer.
- Tokens: reviewer: not available.

CHANGES REQUESTED
STATUS: DONE
