# Review R1: provider registration in the providers plugin

Head reviewed: 5e82f3d9 (delivery commits fe4fba4f, b29fa274, f3c82f83, fbe30cb5, 92f9b472, 2ef0bfa9, b93c7ae3 and the
named part of 3e1202b8). Base 50c62e1d. Sensitive data: none found in the added lines of the delivery commits.

## Major (refuses)

### 1. A referenced key with white space inside is sent to the provider

`plugins/providers/src/backend/services/connection-test.ts:288-294`

AC 36 of `plan.md`: such a key is refused "with no request when it comes from the environment or a reference".
`requestListing` refuses only a blank resolved key; one with a space inside goes out as `Bearer ...`. Three paths use it:
the listing done by a save, `POST /providers/:id/test`, and the new `POST /providers/models`. The turn path is right
(`ChatCompletionsClient.stream` refuses). `[C36-send]` covers only the turn path, so it passes. The missing check is
older than this delivery; the delivery states the rule and adds a route that reaches the gap.

Run: a temporary jest probe on the built server (`providers-driver-support.ts`, local https fake), with
`HARNESS__PROVIDERS__ENV_CREDENTIALS=SPACED_REF` and the fake value `SPACED_REF="fake a b"`; one row with
`credentialRef: "${credential:SPACED_REF}"`. Requests the fake received:

```
spaced seen on save    [["/v1/models","Bearer fake a b"]]
spaced seen on test    [["/v1/models","Bearer fake a b"]]
spaced seen on models  [["/v1/models","Bearer fake a b"]]
```

Required: no request on any of the three.

Fix: refuse white space inside the resolved key next to the blank check, and extend `[C36-send]` to test and listing.

## Major, older than the delivery (does not refuse)

### 2. A refused create replaces the stored key of a disabled provider

`plugins/providers/src/backend/services/ProvidersService.ts:500` (duplicate check), `:525` (key stored), `:557` (row refused)

The duplicate check reads the selector, which does not hold disabled rows. The key is stored before the row is refused,
so the old key is lost although the answer is 409. The comment of `create` says an invalid request never rotates a secret.
The base has the same order; there the deepseek id skipped the check too.

Same probe: create `dup` disabled with key `fake-first`, create `dup` again with `fake-second`, then test the row:

```
dup second                    409 Record with id dup already exists in table harness_provider_settings
dup key after refused create  [["/v1/models","Bearer fake-second"]]
```

Expected: `Bearer fake-first`. Fix: look for the saved row before `provisionCredential`. It needs a BUG file if it is not
fixed with finding 1; none was written, as this run may write only this report.

## Minor and notes

- `package-lock.json` is invalid JSON in 92f9b472, 2ef0bfa9 and b93c7ae3 (`JSON.parse`: "Expected double-quoted property
  name ... line 24615"): the peers of the providers plugin were inserted inside `plugins/rewind`. 5e82f3d9 repaired it and
  the head parses. An install or a bisect on those three commits fails.
- `plugins/providers/src/backend/services/ProvidersService.ts:659-684`: changing only the address of a row sends its stored
  key to the new address during the save (probe: `[["/v1/elsewhere/models","Bearer fake-moved"]]`). AC 20 asks to keep an
  untouched key, so this follows the plan, but `POST /providers/models` refuses that same key for that same address.
  Owner's decision: keep it, or ask for the key again when the host changes.
- A provider id `constructor` passes the id pattern and answers 500 on create and on delete (`bucket.find is not a
  function`). `GET /ai/providers` still answers 200.
- `plugins/providers/src/ui/components/models/models.component.ts:211-246`, by reading only: editing another provider while
  a listing is in flight opens the dialog with the models of the previous one.

Documentation slips (listed, not fixed):

- `plugins/creator/skills/creator/harness-provider/SKILL.md:66,121`: the template that the creator plugin ships imports
  `DeepSeekHttpClient`, which no longer exists. The name is now `ChatCompletionsClient`. Code generated from it does not
  compile, so correct this one first.
- `src/core/llm/LlmService.ts`: `provider` getter, "the configured provider identifier .".
- `plugins/providers/README.md`: the id rule leaves out dots, which the pattern accepts.
- `tests/integration/server/providers-driver.mjs`: the header names a `rename` message that does not exist.
- `.env.template` names removed classes: already in `TICKET-22-12-2026-67`.

## Checked and right

- `tests/integration/server/providers-registration.test.ts`: exit 0, 20 passed (C2, C3, C5, C8-C11, C13, C15, C23, C25,
  C27, C28, C36-save, C37-server).
- `plugins/providers/tests`, `tests/unit/core/llm`, `context-window`, `env-credential-allowlist` and three structure suites,
  4 workers: exit 0, 24 suites, 272 passed.
- `npx eslint src/core src/plugins src/server plugins/providers tests/integration/server/providers-registration.test.ts`: exit 0.
- By reading, with the tests above: the environment key goes only to the environment address and never to a saved row;
  vendor key names stay scrubbed; the row keeps only the reference; old rows are read and not rewritten; the window follows
  provider and model; one address rule serves form and server; disposing the adapter unbinds and enabling rebinds.
- `src/ui/harness/providers/` has no change since the base. The delivery's skill edit is only the `@uislot` path. The layout
  contract moved to `src/ui/slots` with the same members, and the three pages changed only imports and base class.
- Tests use local or injected transports. None relaxes the address or egress rules.
- The regression tests that the plan requires exist, apart from the gap in finding 1.
- Quality scripts (50c62e1d..b93c7ae3): 0/100, "Block". Its five critical hits are fake keys in tests and a line of prose in
  `src/core/AGENTS.md`; read and rejected as false positives. The score refuses nothing here.

## Not verified

- The screen in a browser: the owner validates it.
- Typechecks, build, `npm run test:frontend` and the whole `Run unit` line: results of the orchestrator, not repeated. The
  full jest suite and `check_proofs.py` were not run, by order.
- That each regression test failed before its change: the base was not checked out.
- Compaction on the first step after a session moves to a model with a smaller window.
- The implementer's completion section and token report are missing from `REPORT.md`; not held against the delivery, by order.

Reviewer tokens: not available.

STATUS: CHANGES REQUESTED
