# Hooks parity — review, round 2

Scope: incremental `6e886a7d` (plus `29195252` report). Head tested: `29195252`, scratch copy with isolated HOME/HARNESS__HOME, mock LLM, linked `node_modules` (SDK, open-with, hooks, webhook built there).

## Round-1 finding — closed

- Shared rule `harness-plugin-sdk/src/shared/webhook-path.ts` is used by both `validateWebhookSettings`/manifest schema and `isWebhookIngressRequest`; prefix stays exact lowercase, segment accepts `[A-Za-z0-9._-]+`, refuses `.`/`..`, trailing slash, query, fragment, `%`. Controller compares the raw incoming path exactly with `settings.path`; `readBoundedBody` settles for already-read/already-aborted/no-listener streams and treats `close` as abort unless complete.
- Probe results (`R2_RESULTS`, scratch probe against a token server on `0.0.0.0`, configured `/webhooks/github/MyHook`):
  - config save uppercase path 201; signed delivery without bearer **202**; with bearer **202** (no hang).
  - same path other cases refused: `/webhooks/github/myhook` 404 (both), `/webhooks/github/MYHOOK` 404.
  - upper prefix, trailing slash, query, percent, dot/dotdot public: 401 without bearer; with bearer 404 promptly (`timedOut` never occurred).
  - fragment, double slash, GET, bad signature: 401; oversized body: 413.
  - mid-stream abort then next signed delivery: **202** (server healthy); unit `controller.test.ts` proves the aborted request itself settles with 400.
  - lowercase configured path restored: exact 202; upper-prefix/trailing/query/encoded/dotdot/GET 401; bad sig 401; `my.hook_1-a` 202.

## Gates (scratch `29195252`)

- Build/typecheck: SDK build, hooks/webhook/open-with builds, root build exit 0; `tsc` root, hooks, webhook, frontend `app`, `spec`, `browser-app` all exit 0 (the shared subpath resolves in browser-app through the SDK package exports).
- Unit: 5 suites, 25 tests passed (`webhook` settings/signature/ingress/controller + `plugin-http-registry`).
- Integration: 3 suites, 9 tests passed (`webhook-auth`, `webhook`, `plugin-host-auth-bypass`).

## Notes

- Flagged decisions in `ROUND-2-REPORT.md`: pure SDK subpath shared between settings and core ingress (sound; single rule, no duplicate regex, frontend maps only that pure module); refusing `.`/`..` in settings/manifest validation too (sound, matches public refusal list).
- Carried note from round 1 (out of this fix's scope): `POST /plugins/:id/enable|disable` remain reachable by a non-local holder of `HARNESS__AUTH__TOKEN`; config/settings/trust routes and `harness_plugins` are guarded.
- Documentation fixes: none. Documented symbols: none added by reviewer.
- Tokens: reviewer: not available.

APPROVED
STATUS: DONE
