# Skills parity — review round 1 report

**Branch:** `spec/terminal-plugin-owned-ui`
**Finding:** `REVIEW.md` refusing finding at `src/core/skills/SkillFsProvider.ts:435`.
**Fix commits:** `fcd92232` (tests + failing evidence), `980b64eb` (fix + passing evidence); review docs/evidence at `d55b050c`.

## Root cause

`SkillFsProvider.discover()` lists candidates under the configured root spelling
(`join(root, entry.name)`), which keeps a symlinked root unresolved. `load()` compared
`realpath(root)` with that unresolved `candidate.path` through `isInside(...)`, so a skill listed
from a symlinked project, user or custom root (or a workspace reached through a symlinked folder)
failed the root-membership check and returned `undefined`; `SkillRegistryService.load` then threw
`[SKILL_NOT_FOUND][404] Skill "..." disappeared while loading`.

## Failing tests first (`fcd92232`)

- `tests/unit/core/skills/skill-fs-provider-parity.test.ts`:
  - `loads and saves skills through symlinked project, user and custom roots while refusing an escaping symlink inside a symlinked root` — symlinks the workspace folder, `.harness/skills`, `~/.decaf-harness/skills`, `~/.agents/skills` and a custom root; asserts catalog listing, `registry.load` for all four linked skills, refusal of an escaping symlink inside the linked root, `registry.save` through the custom link writing to the real target, and canonical `observeMutation` acceptance/refusal.
  - `watches a symlinked root and notifies on a change inside the linked target` — watches a symlinked root and asserts a change in the real target triggers the callback and the skill loads.
- `tests/integration/server/skills-parity.test.ts`: `[C24b] serves source and saves through a symlinked custom root and still refuses an escaping entry` — exercises `GET /skills/:name/source`, the catalog and `POST /skills/:name` save through a linked custom root.

Pre-fix output (`evidence/round1-failing-tests.txt`): first test fails with
`[SKILL_NOT_FOUND][404] Skill "project-linked" disappeared while loading`; watcher test fails at
`provider.load("first-skill")` with `undefined`. Integration pre-fix (`evidence/round1-integration-symlink-failing.txt`):
`GET /skills/linked-custom/source` returns `404` (log: `Skill "linked-custom" disappeared while loading`).

## Fix (`980b64eb`)

- `src/core/skills/SkillFsProvider.ts` `load()`: resolve `candidate.path` with `realpath` before
  comparing it with each root's `realpath`; `readSkillFile` still independently re-checks symlink
  confinement against `realRoot`. A missing candidate resolves to `undefined` and an escaping
  symlink is still refused.
- `observeMutation()`: in addition to the syntactic check, resolves target and root with
  `realpathSync` when the target exists, so a canonical tool-written path is still recognized when
  the root is configured through a symlink. Flagged as a small reversible extension in the same
  symlink-mismatch class (no watcher/save behavior change).

## Source endpoint, watcher and save path checks

- **Source endpoint:** `SkillsApiService.source` calls `skills.load`; the fix makes it succeed for a
  linked root and it still reads/truncates through `stat`/`readFile`/`open` on the listed path.
  Covered by integration `[C24b]` and the live run.
- **Watcher:** `ensureWatched` uses `stat` (follows symlinks) and a recursive `fs.watch` on the
  root; Linux follows the symlinked root and reports nested target changes. No watcher code change
  was needed; the unit watcher test now proves the behavior (pre-fix it failed only because
  `provider.load` returned `undefined`).
- **Save path:** `save()` writes `join(root, name)/SKILL.md` through the configured root, so a
  symlinked root writes to its real target; `ensureWatched` is invoked with the same root. Covered
  by unit save assertions, integration `[C24b]` and the live project/custom saves.
- **Escaping symlink:** still refused in discovery/load (`readSkillFile` and `discover` checks);
  asserted in the unit test and `[C24b]`.

## Verification after fix

- Unit: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/skills/skill-fs-provider-parity.test.ts --runInBand --verbose` — 6/6 passed (`evidence/round1-unit-after.txt`).
- Integration: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/skills-parity.test.ts --runInBand -t "C24b" --verbose` — 1/1 passed, 13 skipped (`evidence/round1-integration-symlink.txt`).
- `npx eslint src/core/skills/SkillFsProvider.ts tests/unit/core/skills/skill-fs-provider-parity.test.ts tests/integration/server/skills-parity.test.ts` — exit 0 (`evidence/round1-eslint.txt`).
- `npx tsc -p tsconfig.json --noEmit` — exit 0 (`evidence/round1-typecheck.txt`).
- Not run: full suite (per instructions); one heavy job at a time.

## Live run (scratch copy, fixed HEAD)

Scratch copy created with `git archive HEAD` at `980b64eb` under
`/tmp/claude-1000/s/495706334736/scratchpad/skills-r1.DSoA6z`; `node_modules` and
`src/frontend/node_modules` linked with `ln -sfn`; `npm run build`; isolated `HOME`/`HARNESS__HOME`/
`PERSISTENCE__ROOT`; own ports 47331 (server), 47332 (`ng serve`), 47333 (OpenAI-compatible stub
`model-stub.cjs`); `PLUGINS__DISABLED__0=@decaf-ts/harness-genui`; workspace link
`live/workspace-link` -> `live/real-workspace`, `.harness/skills` -> `live/real-project-skills`, and
custom root `live/custom-link` -> `live/real-custom`.

Results (`evidence/round1-live-api-results.json`, `evidence/round1-live-results.json`):

- `GET /skills` lists `review-pr` (project), `linked-custom` (custom) and both skills saved through
  the links.
- `GET /skills/{review-pr,linked-custom,project-saved,custom-saved}/source` all return **200** with
  bodies; the project and custom saves landed in the real target directories through the links.
- Mock model `skill` tool call for `hello` succeeds: the tool result contains the linked skill body,
  no `SKILL_NOT_FOUND` event is present.
- `/review-pr now` sent as a real user message produces one `developer/message` with
  `<skill_content name="review-pr">` and the linked body.
- Playwright real Angular UI: one `chat-skill-row` (`state=ok`, name `review-pr`, expanded body
  contains `SYMLINKED REVIEW BODY`); one `/review-pr` chip; clicking it renders the source preview
  with frontmatter, body and title `review-pr`; `/skills/review-pr/source` returned `200`.

Servers stopped by PID (ports 47331–47333 confirmed down) and scratch removed with
`node_modules/.bin/rimraf`.

## Flagged decisions

- `observeMutation` canonical fallback added alongside the requested `load` fix; reversible if the
  reviewer wants the diff limited to `load`.
- `SkillRegistryService` is a decaf `@service` singleton in the test process, so the new unit test
  calls `registry.configure(...)` with its linked custom root to override preferences left by the
  earlier test.

## Tokens

- round 1: not available

STATUS: DONE
