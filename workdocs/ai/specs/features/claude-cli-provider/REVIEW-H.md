# Review of track H: profiles

Reviewed `7656859b`, `f70adbd5`, `f82e5868` (`git show` of each) against `plan.md`, `checks.md`, `guide.md`,
`IMPLEMENTER-PROMPT-H.md`, `REPORT-H.md` and the hand-over of `REPORT-E.md`, root and plugin `AGENTS.md`.
Skills loaded: `code-reviewer` (with `rules/universal.md` and `languages/typescript.md`), `security-check`,
`typescript`, `harness-plugin` with `references/persistence.md`. The reviewed files are unmodified in the
working tree (`git status` on the three paths is empty), so what was reviewed is what is committed.
Uncommitted files of other tracks were left alone. Nothing was committed, pushed, reset or restored.

## Checks re-proven (commands and real output)

- `cd plugins/providers && unset CLAUDE_CONFIG_DIR && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/cli/profiles --verbose`
  → `Tests: 18 passed, 18 total`. C42, C17 (profiles), C46, C47, C48, C72, C49 (held, link), the nine
  update-refusal cases and the terminal token/default case, each with its check id, all green.
- `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/cli-provider.profiles --verbose`
  (after `npm run build` + both plugin builds under the flock, without `CLAUDE_CONFIG_DIR`) →
  `Tests: 7 passed, 7 total`: C43, C44, C45, C49, C50, C63, C61, each with its check id.
- Baseline gates: whole `tests/unit/cli` → `Test Suites: 8 passed`, `Tests: 87 passed, 87 total`;
  `cli-provider.base` without `CLAUDE_CONFIG_DIR` → `Tests: 9 passed, 9 total` (no C1 failure);
  `npx tsc -p tsconfig.json --noEmit` → exit 0; plugin typecheck → exit 0; `npx eslint` on the three
  files → `No issues found`. All as the report states.

## Would each test fail if its claim were false?

- C43 asserts the exact `201` body, `statSync(...).mode & 0o777 === 0o700` and an empty folder — fails on
  a wrong mode or a folder the harness did not make.
- C44 loops `""`, 65 chars, `..`, `undefined` for `400` and `Work`, `" work "`, `terminal` for `409` —
  fails if any passes.
- C45 signs in through the answered `signInCommand` and asserts account/plan of the profile and of
  `terminal` — fails if the command is wrong or the login is not read back.
- C49 (server) asserts `409` for `terminal` and the default, removal `200` with folder gone, the secret
  name gone from every file under `data/` and `harness/`, and a second removal `404` — fails on a leaked
  secret or a surviving folder.
- C50 asserts the token is in no answer text and no stored file, while the fake receives it as
  `CLAUDE_CODE_OAUTH_TOKEN` only with its own `CLAUDE_CONFIG_DIR` — fails on any leak or wrong delivery.
- C63 asserts rename + default with `200`, bad names `400`, `terminal` as a name `409`.
- Unit: C42 asserts `login("terminal")` is `{}`, the CLI config carries no folder/token for it, three OS
  environments come back untouched, no `cli` folder is created. C48 asserts the refusal names the profile,
  `otherStarts()` (every non-state start) is empty, only the profile's own folder appears in the fake's
  calls, `processes.size` is 0. C49 (held) counts two holders and a double release before removal succeeds.
  C49 (link) points the folder at a path outside and at another profile's folder and asserts both targets
  survive with `409`. C72 asserts default + no session after removal. C17 asserts the whole list comes back
  with `stale`/`renewal`, `use` lets the message through and `fake.calls()` stays empty — no process at all.
  Each would fail on the claim being false.

## Two cases nobody named (reviewer probes, run as a temporary file, deleted after)

- PROBE1 — two removals of the same profile at once (`Promise.allSettled`): one fulfilled, the other
  rejected `404`; the list afterwards has only `terminal`. The per-CLI lock holds; no double deletion.
- PROBE2 — case-insensitive names against another profile: `TERMINAL` and `WORK` on `create`, and `WORK`
  as a rename of another profile, all `409`; the list keeps `terminal, Work, Office`. First probe version
  expected a rename to a case variant of the profile's own name to conflict — it does not (its own name is
  excluded, `CliProfiles.ts:462-467`); that is correct idempotent behaviour, the probe was wrong, not the code.

## Sensitive data

`SENSITIVE DATA: none found` — the diff holds only placeholder fixtures: `person@example.test`,
`work@example.test`, `gone@example.test` (`.test` TLD), the fake token strings `not-a-token` and
`the-login-token-of-the-user`, written to temp folders the tests remove. No credential, key, host or PII.
No history check needed (nothing to track). No `workdocs/ai/project/secret-allowlist.md` exists.

## Refusing findings

None. No proof-backed defect was found at the head: folder removal checks the realpath and `rm`s the
resolved path (`CliProfiles.ts:504-521`); the folder id comes from the stored row, never from the request
text (`CliProfiles.ts:144`); `0700` is forced with `chmod` right after `mkdir` (`CliProfiles.ts:258-260`);
no token reaches an answer, a log, an error or a row (C50, C67, `CliProfile` has no token field); names go
into no path or command; `use` refuses signed-out and repeated logins before the conversation starts and
keeps the session profile only while its row exists (`CliProfiles.ts:385-402`); hold and removal cannot
interleave (both inside the per-CLI lock).

## Notes (not refusing)

- NOTE-1 (Minor): the creation order of profiles rests on the id — `p` + base36 stamp + random hex — and
  `rows()` sorts with `localeCompare` (`CliProfiles.ts:443`). Lexical id order equals creation order only
  while stamps keep one base36 length (until ~2.82e12 ms, ~2059) and while `localeCompare` agrees with
  code-point order for `[0-9a-z]` (it does today). A plain `<` compare would make the claim unconditional;
  AC 37's "the later one is repeated" leans on this order.
- NOTE-2 (Minor): `requireUsable` takes the earlier profiles' logins from their last known row state
  (`CliProfiles.ts:423-426`): a profile that signed out after its row was written still counts as repeated
  until its state is asked again. Covered by the flagged decision; the error names both profiles.
- NOTE-3 (Minor): non-null assertions in `view()` (`CliProfiles.ts:435`) and `hold()` (`CliProfiles.ts:490`)
  — every reachable path contains the id (create/update validate the row first; hold counts before any
  release). Style only.
- NOTE-4: flake — the first server run failed C45 once, inside the test's own `execFileSync("/bin/sh", ...)`
  sign-in spawn, before any assertion; the same command on the unchanged tree passed `7/7` immediately after
  (both runs above). Environment flake, not a defect of the diff.
- Quality Gate scripts skipped: the task diff is 4 files (service, two test files, report) — the ≤4-file
  skip of the review method applies; the manual sensitive-data scan ran regardless.

## Judgement of the flagged decisions, against the plan

1. `p<stamp><random>` id vs a `createdAt` field — accepted: order comes from the id without a model change
   (NOTE-1 says when that claim needs a second look).
2. `terminal` inside the repeated comparison — accepted: criterion 37 says "another profile"; terminal is
   a login like any other, and C46 proves it.
3. Per-message state question, earlier logins from last known — accepted: AC 37/C48 want the sign-out seen
   at once; asking all profiles per message would cost a process each. Marked `ponytail:` in the code.
4. C48 "starts no process" = no process of the conversation — accepted: knowing the profile is signed out
   requires `auth status`; the test proves only state questions ran, in the profile's own folder.
5. Taken name answers `409` on `PUT` too — accepted: the note under the Surface table gives `409` to a
   taken name; the PUT row omits it.
6. Case-insensitive names, `terminal` taken, `terminal` renameable — accepted (surface names no rule;
   rename persists through the row, the only store); probe 2 proves the behaviour.
7. `POST` with the program not installed still creates and answers no sign-in command — accepted: AC 47
   makes the screen ask to install first; no `CliDriver` method for it.
8. `isDefault: false` on the default and a token for `terminal` answer `400`; a token is replaced, never
   taken away — accepted: nothing in the plan asks for token removal, and removal of the profile does it.
9. A repeated profile may become default and its messages fail with the reason — accepted: criterion 37
   says "shall not be used", and `use` refuses it; the surface has no status for refusing the change.

## Left open for track G, as the report says

The report's "Proven only with the turn of track G" table names C46/C47/C48/C50/C72/C49 for the turn
(chat error, `CliSession.profile` written, `CLAUDE_CODE_OAUTH_TOKEN` on the conversation process, fenced
conversation, `DELETE` `409` while answering). Present and properly disclosed; not re-proven here.

## Documentation

Doc comments of `CliProfiles` and the new `CliProfileUse` match the behaviour (`@throws` lists match the
code paths); the report's documented symbols list is accurate. No `DOC FIXED` lines: nothing stale found.

## Tokens

Not available: the harness exposes no token counts to this run.

APPROVED
STATUS: DONE
