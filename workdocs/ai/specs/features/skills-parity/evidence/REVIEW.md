# Skills parity — reviewer round 1

Reviewed range: task commits `5576ed0` … `9232c5c` (plus later commits of the same task: `1513533`, `76dae84`), at repository HEAD `a9d00560` (HEAD moved during the run; task files unchanged).
Scratch: `/tmp/claude-1000/s/495706334736/scratchpad/review-1101072` (`git archive 9232c5c`, `node_modules` and `src/frontend/node_modules` linked, `tsc -p tsconfig.json --noEmit` exit 0, `npm run build` exit 0).

## Gates (own runs, at head)

- Structure C38/C39: both exit 0.
- `tsc -p tsconfig.json --noEmit` exit 0; `tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` exit 0; `tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` exit 0; eslint on the checks list exit 0.
- Run unit: 4 suites, 13 tests passed. Run integration: 1 suite, 13 tests passed.
- C41: 6 suites, 24 tests passed. C42: 6 suites, 26 tests passed. C37 exit 0. `tests/unit/frontend/harness-ui/b15-standards.test.ts`: 9 passed.
- C40: `ng test harness-client --watch=false --list-tests` names all 5 specs (`chat-message`, `chat-reference-text`, `chat-skill-row`, `harness-right-panel`, `harness-skill-source-preview`).
- Run fe: 7 files, 100 tests passed.
- `git show` of the 15 task commits touches no `plugins/**` and no `src/core/agent/AgentLoopService.ts` (the base..HEAD diff of those paths is neighbour work only).
- `check_proofs.py skills-parity`: 46 pass; C42 failed only while a neighbour's uncommitted files were in the tree and passes on my own run; C15 (open slice W) no test; C43 has no Walked line (live was run here, below).

## Live scenario (own run at 9232c5c scratch build)

Real app (`node bin/server.cjs` port 47131, `ng serve` port 47132, stub model port 47133, isolated HOME / HARNESS__HOME / PERSISTENCE__ROOT, workspace with `review-pr`, `only-user`, `only-model`, 300 KiB `huge`). Evidence: `evidence/review-head-live/requests/req-*.json` (19 requests), `review-head-after-results.json`, `review-head-steps67-results.json`, `review-head-step7-results.json`, `review-head-*.png`.

- Step 1: first request holds one catalog with `only-model` and `review-pr`; no `only-user`, no `huge` (server warns 307245 bytes > 262144).
- Step 2: `skill` call renders as the `Skill` row with `review-pr`, state `ok`, outside tool groups; expanded mouse shows `Instructions` header, 92 lines, scrolls; Enter collapses, Space expands.
- Step 3 (see note 1): `/review-pr now` driven through `POST /sessions/:id/messages`; one user bubble with one interactive chip `/review-pr`; request holds `/review-pr now` then one `<skill_content name="review-pr">` user block. History: one `user/message` and one `developer/message` (`source.kind: skill`); skill text is not a chat bubble (0 occurrences in the DOM).
- Step 4: right closed → chip click opens the region and `skill.source` tab with raw source (`name: review-pr`, `# Review PR`); keyboard Enter opens with focus on chip; clicking `/only-user` while the tab is open switches the preview; 390 px opens the drawer in light and dark.
- Step 5: `/nope` is a plain `SPAN` chip, no skill block in the request.
- Step 6: invalid cap `1` shows `* The minimum value for this field is 3.` and saves nothing; cap 10 + excluded `review-pr` → PUT 200, values survive reload; session gains a replacement catalog (`initial: false`, names `["only-model"]`); next request has the replacement catalog without `review-pr`.
- Step 7: server restarted on the same persistence; `after-restart` appended no catalog event (initial count 1 before and after, same catalog events).
- Extra probes: invalid stored `skills` group edited by hand → boot survives with a warning and defaults (`skills=200`, all three skills listed); fork at the `/review-pr` message inherits the catalog event and a message in the fork appends no second initial catalog; `dark.applied` true; running and failed rows (`no-such-skill` → `[SKILL_NOT_FOUND][404] ...`, status `Failed`); preview loading/failed/truncated states observed with route interception on the real app. Console errors were only neighbour/scratch 404s (`/providers/default`, `/open-with/apps`, `/terminal/interactions`, `/catalog/stream`, `/sessions/<new>/commands`) and the injected 500.

## Refusing findings

### 1. Blocker — a symlinked skill root is listed but cannot load

`src/core/skills/SkillFsProvider.ts:435` (in `load`, root-membership re-check)

`load()` compares `isInside(resolvedRoot, candidate.path)` where `resolvedRoot = realpath(root)` but `candidate.path` is built from the unresolved root. When a root itself is a symlink (e.g. `~/.agents/skills` or `~/.decaf-harness/skills` linked into a dotfiles repo, or a workspace path through a symlinked directory such as `/tmp` on macOS), `discover()` succeeds and lists the skill (catalog, `GET /skills`, source path), while `load()` returns `undefined` → `SkillRegistryService.load` throws `[SKILL_NOT_FOUND][404] Skill "..." disappeared while loading`. Consequences: the `skill` tool fails, `/name` injects nothing, the chip preview fails (`GET /skills/:name/source` 404). The base `load()` had no such root re-check, so this was introduced by the change.

Command (scratch copy, compiled `lib/cjs`):

```
node /tmp/claude-1000/s/495706334736/scratchpad/review-1101072/probe-sym/run.cjs
```

Output at head:

```
discover: {"skills":[{"name":"foo","description":"Foo skill.","source":"project","path":".../probe-sym/links/skills/foo/SKILL.md","invocation":{"modelInvocable":true,"userInvocable":true}}],"complete":true}
load: undefined
```

Required: `load` resolves the listed winning skill (`{ name: "foo", content, ... }`). Fix: resolve `candidate.path` with `realpath` before the `isInside` check, or compare `realpath(candidate.path)` with `resolvedRoot` as `readSkillFile` already does.

## Notes (not refusing)

1. Open slice W dependency: at this branch head the commands-parity composer slice (`45430a5e`, ancestor of `9232c5c`) refuses `/review-pr now` as an unknown slash command, so the live step 3/5 sends could not go through the workspace composer (first driver run: no `SessionsApiService.sendMessage` in the server log, timeout waiting for the reply; test `an unknown typed command is never downgraded to a prompt`). This is the ordering dependency the plan documents (W must land with or after commands-parity); W is excluded from this delivery per dispatch, and the working tree's uncommitted command-directory change is the other session's W work. Once W lands, the composer path needs a recheck.
2. Structural heuristic scores (`code_quality_checker.py`): `SkillFsProvider.ts` 47/F (17 smells), `SkillRegistryService.ts` 30/F (24 smells), mostly file length/complexity; no correctness consequence observed, note only. `pr_analyzer.py`/combined report not run: the task commits are interleaved with neighbours, so a contiguous range would mix tasks.
3. `SkillCatalogPublisher.ensureInitial` reads the full session history on every `agent/pre-step`; acceptable for now, could be a projection later.
4. No sensitive data found in the task diff; `workdocs/ai/project/secret-allowlist.md` does not exist.

## Flagged decisions (all judged sound)

- REPORT.md `## Decision`: one `SkillCatalogSnapshot { skills, complete }` with per-skill `invocation`, filters in catalog/tool/`/name`/endpoints, validated preferences pushed into the registry — followed in code.
- REPORT.md → C26 Origin checked on writes only (GETs carry no CORS header): sound; platform middleware, foreign page cannot read the response.
- REPORT.md → `/name` stored as existing `developer/message` with a `user`-role message: sound; verified one `user/message`, fork works, not a bubble, survives next turn.
- REPORT.md → `<workspace>/.harness/skills` still scanned first and write target when `.git` root differs: sound (C1).
- REPORT.md → source names keep `project`/`custom`/`user` + `project-agents`/`user-agents`: sound (Landing ranks, existing rows).
- REPORT.md → C24 cut applies to a provider-listed file over 256 KiB (fs skills skipped at 256 KiB): sound; AC 3 makes it unreachable for fs skills, C24 uses a provider with no limit.
- REPORT.md → C19 accepts `var(--dcf-harness-*)` or `dark:` pairs: sound; tokens flip with the palette (C19 + dark screenshots).
- REPORT.md → comma-separated settings text fields: sound, follows Files settings; kit has no list editor; live verified.
- REPORT.md → skill row and `/name` chip fixed in `chat-message`: sound; verified in the real workspace chat.
- REPORT.md → preview hidden from right-panel launcher: sound; verified live (no launcher card) and C35.
- API-REPORT: `HOME` first then `homedir()` for roots: sound (needed for test isolation; production same on POSIX).
- API-REPORT: unit fixtures gained required `invocation`: sound (contract says every summary carries it).
- API-REPORT: `loadUnexcluded` for saving an excluded name: sound (covered by `1513533`).
- API-REPORT: C22 strengthened in A4: sound.
- API-REPORT: renderers filter non-model-invocable entries themselves: sound (defense in depth, C7).
- API-REPORT: ancestor watcher segment filter + `pendingWatches` coalescing (`a3ee372`): sound (fix for C41/C32 leaks).
- API-REPORT: `isHostCommand` optional predicate from `ctx.commands.has`: sound for now; W extends it.
- CLIENT-REPORT: opener takes the skill name and binds `requestRightPanelEntry('skill.source', { name })`: sound.
- CLIENT-REPORT: `requestRightPanelEntry(id, data?)` + `showInLauncher?: boolean`: sound, recorded as AD-059 in the plan status.
- CLIENT-REPORT: trigger background token instead of `bg-transparent`: sound (C19).
- CLIENT-REPORT: U3 i18n keys in the U2 commit: sound (shared files, C37 green).
- CLIENT-REPORT: comma-separated conversion helpers in `SkillPreferencesSettings.ts`: sound.
- CLIENT-REPORT: invalid cap blocked by model min/max plus server normalizer: sound; live verified.

## Documentation fixed by the reviewer

Commit `e695154d` (`DECAF-895 docs(skills): update core and server maps for skills parity`), markdown only:

- `DOC FIXED: src/core/AGENTS.md:35` — module-map rows for `SkillRegistryService`, `SkillFsProvider`, `SkillCatalogPublisher` updated and `SkillInvocationService` added; `:165` skills invariants updated (ranks, invocation policy, exclusions, initial catalog, `/name` injection, five roots, model-invocable tool).
- `DOC FIXED: src/server/AGENTS.md:21` — `SkillsApiService` row gains `source`; `SettingsService` row gains the `skills` group; `skills.controller.ts` row gains `GET /skills/:name/source` and the save guards.

## Tokens

not available

CHANGES REQUESTED
STATUS: DONE
