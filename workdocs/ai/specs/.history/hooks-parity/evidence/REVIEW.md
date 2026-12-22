# Hooks parity — review

Scope: hooks-parity commits from `6560908e` plus the part-2 suite fixes (`af1ac998`..`cecd14ee`).
Head under test: `0ef7687c` (scratch copy, ram server, mock LLM). Later same-task commits `283d8f01` (catalogue descriptions fix) and `38a2a889` (unused imports) landed during the review; current head `db5896c6`. Tree/conventions re-checked `OK` at `db5896c6`.

## Gates (scratch `0ef7687c`)

| Gate | Result |
| --- | --- |
| `check_proofs.py hooks-parity` | `Result: 63 pass, 0 fail` |
| C36/C37 `check_structure.py tree/conventions` | `OK`, `OK` (also `OK` at `db5896c6`) |
| Build (6 `tsc`, both plugin builds, root build, eslint) | exit 0 each |
| Run unit | 6 suites, 15 tests passed |
| Run integration | 7 suites, 27 tests passed |
| Run fe | 4 files, 14 tests passed; both component spec files named |
| Run regression | 31 suites, 309 tests passed (`terminal-plugin-structure` rerun in repo: `git grep` needs `.git`, absent in the archive) |
| Run regserver | 4 suites, 6 tests passed |
| C40 `--list-tests` | count = 2 |

Probes (scratch `tests/integration/plugins/hooks/zz-review-probe.test.ts`, own server on `0.0.0.0`, isolated HOME/HARNESS__HOME, mock LLM):
- Held: env allowlist + denied passthrough rejected (400); guard order `auto`/`ask`/`never` (`deny_*` = `HOOK_DENIED "no rm here"`, `allow_never` = `APPROVAL_REJECTED`); off/on (`before:0, during:1, disabled:1, reenabled:2`); trust `..`/symlink escape = invalid, swapped symlink = untrusted; timeout kills child process (`childAlive:false`); remote hooks/webhook routes 403 with bearer + `X-Forwarded-For: 127.0.0.1` and Host trick; encoded slash / `..` / GET webhook ingress 401; bad signature 401; blocked prompt absent from events and later requests; one webhook delivery = one `user/message`.
- C24: existing `after-hooks-*` / `after-webhooks-*` / `after-analog-providers-*` screenshots inspected (light/dark, 1280/390, stacked at 390); browser not re-booted. `live-scenario.json` four keyboard `false` entries are the documented script-order artifact.

## Refusing findings

1. **Part 2 required — catalogue description fallback (confirmed at `cecd14ee`; fixed by later `283d8f01`)**
   `src/plugins/contributions/context.ts` derived descriptions for event handlers (`Handles the ... event ...`) and routes (`Handles ... requests on ...`), so `p9m-catalogue-live` can no longer catch a missing description; `plugins/hooks/src/backend/services/HookBridgeService.ts:304-327` registered bus handlers without metadata and `plugins/webhook/src/backend/bundle.ts:113-118` registered its route without `description`. Required: explicit descriptions in `plugins/hooks` and `plugins/webhook` and the fallback removed. Proof: `git show cecd14ee` (fallback added; assertion added for it). Status at `db5896c6`: `283d8f01` removes the fallback and adds explicit descriptions in `HookBridgeService` (6 handlers) and the webhook route; no new test guards the missing case.

2. **Blocker — model edits hooks config and runs a hook through `harness_plugins`**
   `src/plugins/tools/harness-plugins.tool.ts:195-210` `update_config` calls `loader.updateConfig` directly; the new hooks plugin config accepts `scope: "user"` sources (trusted by definition) at any absolute path. In guard mode `auto` (`src/core/tools/pipeline.ts:209-213`) `requiresApproval` is auto-allowed, so a model turn changes hooks config, adds a user source and the next tool call executes it. This bypasses the local-only config guard and the project-file trust gate.
   Proof: `TMPDIR=<scratch>/hooktmp NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" ./node_modules/.bin/jest tests/integration/plugins/hooks/zz-review-probe.test.ts --runInBand -t "model updates hooks"` → `PROBE_MODEL_RESULT {"updateError":null,"shellError":null,"marker":true}`.
   Required: model tools cannot edit hooks config or trust files (e.g. `update_config` refuses the hooks/webhook package, or hooks config requires the local-only user path).

3. **Major — `additionalContext` 10 000 cap bypassed**
   `plugins/hooks/src/backend/services/HookBridgeService.ts:667-674` assigns raw `output.stdout` (already up to 1 MiB) as `additionalContext` for codex plain stdout, after `decodeHookOutput`'s cap; `mergeHookOutputs` (`merge.ts:90-95`) and the pre-step join (`HookBridgeService.ts:808-812`) also concatenate without re-capping.
   Proof: same probe command `-t "PROBE context cap"` → `PROBE_CONTEXT {"longestX":20000,"requestBytes":21149}`. Required per AC 28/C29: at most 10 000 characters.

4. **Major — public webhook ingress predicate is wider than the exact route**
   `isWebhookIngressRequest` (`src/plugins/PluginHttpRegistry.ts:60-120`) lowercases the path and drops trailing empty segments, so `/WEBHOOKS/github/primary` and `/webhooks/github/primary/` skip the bearer check and reach the handler without a token (the handler still requires a valid signature; wrong signature 401).
   Proof: same probe command `-t "PROBE webhook route variants"` → `PROBE_RESULTS {"exact":202,"upper":202,"trailing":202,"encoded":401,"dotdot":401,"getNoAuth":401,"badSig":401,...}`. Required per the reviewer probe ("Only the exact POST passes"): `upper`/`trailing` should be 401. The `canonicalIngressPath` doc comment also claims case/trailing slash "never widen" the matched path, which is false.

5. **Major — Webhooks settings broken while plugin is off after save**
   `GET /plugins` redacts `secretEnv` because the key matches `SENSITIVE_KEY` (`src/plugins/inspect/redaction.ts:1-2`); the UI loads `status.config` when the plugin is off (`harness-webhook-settings.component.ts:225-231`) and puts `***redacted***` into `formSecretEnv` (`:204`), which fails `WEBHOOK_SECRET_ENV_PATTERN` (`shared/settings.ts:111-116`): field shows invalid, `Save` disabled, saved configuration not displayed. The off-state spec mocks an unredacted value, so it misses this.
   Proof: `PROBE_RESULTS` → `webhookConfigFromPlugins.current.secretEnv = "***redacted***"` (and `defaults.secretEnv` too). Required: saved configuration with the plugin off is usable and a redacted value is never saved back.

## Notes

- Part 2 strictness of the other suite fixes: `af1ac99` (HOME isolation only), `9d646cf` (test provider mocks only), `0a49dae` (exact arrays extended with `commands`; STEP 3 tightened to exact `["command"]` + 7 ids), `c128209` (removed `workspaces.files` tab reflected as exact empty array / exact 122 rows), `5e1cb44` (adds hooks/webhook rows with empty contributions) — no existing assertion weakened.
- Synthetic test tokens/secrets (e.g. `tests/integration/plugins/webhook/webhook-support.ts:12`, `tests/integration/plugins/hooks/hooks-remote.test.ts:14`, `tests/unit/plugins/hooks/env.test.ts:21`) are fixtures, not real credentials. No `workdocs/ai/project/secret-allowlist.md` exists; owner may list them. No real secret/infrastructure/PII found in task diff.
- Webhook replay/concurrency: no delivery-id dedup or rate/concurrency limit (checks.md swept accepts redelivery as dsh parity); note only.
- `HookTrustStore.ensureLoaded` sets `loaded = true` before awaiting the file read, so a concurrent first call sees an empty map (fails closed); minor race note.
- `WebhookHttpError` extends raw `Error`, against the plugin AGENTS "BaseError subclasses" convention (internal handler only).
- Code-reviewer scripts: `code_quality_checker` plugins/hooks A (95.1), plugins/webhook A (93.1); `review_report_generator` BLOCK 0/100 driven by the 1346-file branch-wide range and heuristic `hardcoded_secrets` hits on the synthetic test literals above plus TypeScript `csharp_blocking_async` false positives. Supporting evidence only.
- Flagged decisions from `REPORT.md` all judged sound: `agent/created` for SessionStart; `agent/pre-step` step-0 input for UserPromptSubmit; first turn waits SessionStart; `subagent/descriptor`/`subagent/end`; re-registering guard after PreToolUse; `ask` via configured `approvalHandler`; Claude tool names (documented in `plugins/hooks/README.md:19-26`); developer/message role `user`; base-bundle `harness-subprocess`/`harness-redaction`; loop-enforced stop cap; peer-address loopback 403; manifest-schema 400; single public ingress; webhook turn at once; `harness-webhooks` service registration; extra `GET /hooks/sources` fields + `GET /webhooks/settings`; Enable toggles also enable plugin; provider-manager analog.
- Implementer-flagged deviations (webhook default model via `LlmSelector`, non-nested add form, 200/201 status codes, live-scenario limits, scratch harness details, webhook has no untrusted state, screenshot script artifact): sound/noted.
- Documentation fixes: none (`DOC FIXED:` none). Documented symbols: none added/changed by reviewer.
- Tokens: reviewer/planner/implementer: not available (harness exposes no token meter).

CHANGES REQUESTED
STATUS: DONE
