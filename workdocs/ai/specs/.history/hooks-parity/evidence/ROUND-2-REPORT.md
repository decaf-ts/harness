# Hooks parity — fix round 2 report

Scope: the single refusing finding in `REVIEW-ROUND-1.md`, fixed in `6e886a7d`.

## Finding closed

- **One shared webhook path rule**: added `harness-plugin-sdk/src/shared/webhook-path.ts`, exported as the pure subpath `@decaf-ts/harness-plugin-sdk/webhook-path`, and used by both:
  - the webhook settings validator (`plugins/webhook/src/shared/settings.ts`), whose exported `WEBHOOK_PATH_PATTERN` now comes from the shared rule;
  - the public ingress predicate (`isWebhookIngressRequest` in `src/plugins/PluginHttpRegistry.ts`).
  The rule keeps the prefix exactly lowercase `/webhooks/github/`, accepts the last segment `[A-Za-z0-9._-]+` (including uppercase) and refuses empty segments, `.`/`..`, trailing slashes, query strings, fragments and percent escapes. The manifest schema pattern matches the same source and also refuses dot segments.
- **Exact configured path comparison**: `GithubWebhookController.handle` compares the raw incoming path (`originalUrl ?? url ?? path`) exactly with `settings.path`, in addition to comparing the decoded segment. `/webhooks/github/myhook` does not reach configured `MyHook` (404), nor do `%48`, trailing slash or query variants.
- **Non-blocking `readBoundedBody`**: rejects immediately (400) when the request is already aborted/destroyed, when the body was already read or the stream ended (`readableEnded`, `complete`, `readable === false`), or when no stream listener exists. A mid-stream abort is handled through treating `close` without completion as an abort, and `data` after abort also settles immediately.
- **Frontend compilation**: the frontend tsconfigs map the pure `@decaf-ts/harness-plugin-sdk/webhook-path` subpath to its source module so Angular spec compilation does not need the Node-dependent SDK shared barrel.

## Failing tests first

Written before the fix and observed failing against the pre-fix source in the scratch copy:

- `tests/unit/plugins/webhook/ingress.test.ts`: uppercase settings-accepted segment was rejected by `isWebhookIngressRequest` (expected true, received false).
- `tests/unit/plugins/webhook/controller.test.ts`: exact path cases returned 202 instead of 404; already-ended, already-aborted and mid-stream-aborted requests timed out (`timedOut: true`) instead of immediate 400.
- `tests/integration/plugins/webhook/webhook-auth.test.ts`: configured uppercase `/webhooks/github/MyHook` returned 401 without bearer instead of 202; the new test also covers bearer delivery promptly, lowercase mismatch 404, uppercase-prefix bearer 404, and public refusal of trailing slash, query, percent escape and dot segments. The test restores configuration in `finally`.

## Verification (scratch copy, own HARNESS__HOME, mock LLM, linked node_modules)

- Typecheck/build: root `tsc -p tsconfig.json --noEmit` exit 0; frontend `tsc -p tsconfig.app.json --noEmit` exit 0; webhook plugin build exit 0; scratch harness build exit 0.
- Lint: changed files exit 0.
- Unit: webhook 4 suites, 10 tests passed; structure/import boundaries/HTTP registry 5 suites, 47 tests passed.
- Integration: webhook auth + webhook plugin 2 suites, 6 tests passed.
- Frontend: webhook component + client 2 files, 7 tests passed.
- Scratch copy was removed with `node_modules/.bin/rimraf`; no servers left running.

## Flagged decisions

- The shared rule lives behind a new pure SDK subpath instead of plugin-local duplication, so plugin settings and core ingress cannot diverge; the frontend maps only that pure subpath to source.
- Settings/manifest validation now also refuses `.` and `..` segments, matching the public ingress refusal list.

STATUS: DONE
