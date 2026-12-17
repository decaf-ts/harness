---
author: claude-code/DeepSeek-V4.1-Flash-2
session: e25bd6b7-d066-4a61-94fe-f03eb9f67137
date: 2026-12-17
---

# BUG: dev launcher ignores `HARNESS__CORS__ORIGINS` from the env file

## Context

Found on 2026-12-17 while reviewing the draft `review-cors-origin-parity.md` at the repository root (branch `refactoring`, commit `079985d`), an analysis of CORS origin parity between the `npm start` dev launcher and the API host/CSRF guard.

## Symptom and evidence

`bin/ng-serve.mjs:406-409` builds the API command as:

```js
const corsDefault = `http://127.0.0.1:${webPort},http://localhost:${webPort}`;
const apiCommand = `HARNESS__PORT=${apiPort} HARNESS__CORS__ORIGINS=\${HARNESS__CORS__ORIGINS:-${corsDefault}} node --env-file-if-exists=${envFile} bin/harness.cjs web`;
```

Two defects share that line:

1. **The env-file value is ignored.** The shell expands `${HARNESS__CORS__ORIGINS:-...}` from the launcher's `process.env`, which never contains env-file values (the file is only parsed into `fileValues`). The assignment is therefore always present on the Node command line, and Node's `--env-file-if-exists` does not override a variable already set in the environment. As a result the resolved-port default always wins, so a `HARNESS__CORS__ORIGINS` set in `.env.local` (or the `--env <name>` file) is silently discarded. An operator cannot add an extra dev origin, for example `http://127.0.0.1:4220` used by `npm run start2`.
2. **Two levels of shell interpolation.** The origins are embedded in a double-quoted `concurrently` argument (`spawn(..., { shell: true })`) and the command is interpreted again by `concurrently`'s child shell. An origin containing a single quote breaks the command; other shell metacharacters are a quoting hazard.

The draft's premise (that the value from the env file always wins and the resolved-port default never applies) was backwards: the variable on the command line is what wins over `--env-file`, and its default is what actually reaches the API.

### How to reproduce

1. In the selected env file (`.env.local` or `.env.<name>`), set `HARNESS__CORS__ORIGINS=http://127.0.0.1:4220`.
2. Run `npm start` (or the fixture in `tests/unit/bin/ng-serve.test.ts`).
3. Inspect the environment of the spawned API command: `HARNESS__CORS__ORIGINS` contains only `http://127.0.0.1:<resolved web port>,http://localhost:<resolved web port>`; `4220` is absent.

A quote in the configured origin, e.g. `http://127.0.0.1:4220,http://o'rigin.test`, makes the `concurrently` command fail before the API starts.

## Suggested fix / starting point

Change only `bin/ng-serve.mjs` (and its tests in `tests/unit/bin/ng-serve.test.ts`); do not touch `.env.template`, `.env.local`, `src/server/bootstrap.ts` or the production CORS guard (do not trust arbitrary loopback origins there).

- Compute the allowlist in JavaScript: take `process.env.HARNESS__CORS__ORIGINS` when set (operator export wins), otherwise `fileValues.HARNESS__CORS__ORIGINS`; split on commas, trim, drop empty entries; append `http://127.0.0.1:${webPort}` and `http://localhost:${webPort}`; deduplicate and join with commas.
- Remove `HARNESS__CORS__ORIGINS=...` from `apiCommand` and pass the merged value through `spawn(..., { env: { ...process.env, HARNESS__CORS__ORIGINS: mergedOrigins } })`.
- Update the file's JSDoc step 4 to describe the merge.
- Test that the `concurrently` fixture receives the merged value in its environment; cover env-file origins plus resolved web origins with duplicate removal, the moved-port case, a single quote in an origin, and process-environment precedence over the env file.
- `start2` (frontend2 on port 4220) stays out of scope for code: adding `http://127.0.0.1:4220` to the env file is enough.

---

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
