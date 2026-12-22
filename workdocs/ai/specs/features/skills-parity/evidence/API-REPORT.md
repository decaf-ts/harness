# Skills parity — API lane implementation report

Lane: API (B0, A1, A2, A3, A4, A5). F and W left for a later run.
Workdir: `/home/demerson/development/pdm/harness`, branch `spec/terminal-plugin-owned-ui`, in place.

## Slices and commits

| Slice | Commit | Summary |
| --- | --- | --- |
| B0 | `5576ed0d` | `DECAF-895 feat(skills): B0 shared skill contracts and preferences` — shared skill contracts, `SkillPreferences` validation, four validation prefixes, shared unit tests, and the spec files (`plan.md`, `checks.md`, `REPORT.md`). |
| A1 | `8ae1097c` | `DECAF-895 feat(skills): A1 ranked filesystem discovery and invocation policy` — five ranked roots, frontmatter invocation keys, 256 KiB/symlink/name skips, incomplete discovery, registry snapshot/configure/preferences, base bundle defaults. |
| A2 | `cf2abe29` | `DECAF-895 feat(skills): A2 server skills settings and save guards` — `skills` validation/push in `SettingsService`, boot read with invalid-group fallback, save size limit, writable-layer guard, excluded-save response, server integration tests C21/C22/C30/C32. |
| A3 | `369eaa16` | `DECAF-895 feat(skills): A3 bounded skill source endpoint` — `GET /skills/:name/source` bounded to 256 KiB on a UTF-8 boundary, 400/404 handling, source endpoint integration tests C24/C25/C26/C28. |
| A4 | `b73f3ddd` | `DECAF-895 feat(skills): A4 initial session catalog and invocation-aware skill tool` — initial catalog on `agent/pre-step`, `complete`/`initial` payload fields, normalized capped descriptions, incomplete notice, `skill` tool policy and envelope neutralization, unit C7/C8/C9/C11/C27 and integration C6/C10/C22. |
| A5 | `d178f7e7` | `DECAF-895 feat(skills): A5 /name skill invocation` — `SkillInvocationService` on `user/message`, durable `developer/message` injection, base bundle wiring, integration C5/C12/C14. |
| fix | `a3ee3726` | `DECAF-895 fix(skills): ignore unrelated ancestor watch events` — ancestor watch events filtered to the root path so sibling writes do not invalidate the catalog (caught by C41). |
| test | `1513533` | `DECAF-895 test(skills): cover saving an excluded skill name` — C5 also proves a save of an excluded name answers with the saved content. |

## Behaviour built (data shape)

- `src/shared/skills`: `SkillInvocationPolicy` (`modelInvocable`, `userInvocable`), `SkillCatalogEntry`, `SkillSourceView` (`name`, `path?`, `content`, `truncated`), `SkillTransport` (`catalog()`, `source(name)`), `SKILL_NAME_PATTERN`/`isSkillName`.
- `src/shared/settings/skill-preferences.ts`: `SkillPreferences` `{ catalogDescriptionMaxLength, excludedSkills, customRoots, watch }`, defaults `{ 500, [], [], true }`, limits 3..2000 / 200 / 20, absolute-root string rule, messages prefixed with the field name and mapped in `validation.ts`.
- `SkillRegistryService`: layers `project` 100, `project-agents` 200, `custom` 300, `user` 400, `user-agents` 500; `SkillDiscoveryResult { skills, complete }`; `SkillCatalogSnapshot { skills, complete }`; incomplete results not cached; `configure(preferences)`, `preferences()`, `isExcluded()`, `loadUnexcluded()`; `save()` only accepts `project`, `custom`, `user`.
- `SkillFsProvider`: defaults scan `<workspace>/.harness/skills` (write target, first), `<projectRoot>/.harness/skills` when different, `<projectRoot>/.agents/skills`, custom roots, `~/.decaf-harness/skills`, `~/.agents/skills`; `stat` size check before read; realpath containment; one warning per skipped file; unreadable root sets `complete: false`; live `configure()` for `customRoots` and `watch`.
- Server: `SettingsService` validates and normalizes `skills` on update, pushes it after persisting, fills skill defaults on reads, and boot reads/validates stored preferences (invalid stored group warns once and boots on defaults). `GET /skills` carries `invocation`; `GET /skills/:name/source` validates the name (400), resolves through the registry (404 unknown/excluded), reads only the listed path with a 256 KiB partial read cut with `TextDecoder({ stream: true })`; no listed path returns the loaded content bounded.
- Catalog: `skills/catalog-update` payload gains `complete` and `initial`; `normalizeSkillCatalogUpdate` reads older payloads as `complete: true`, `initial: false`; digest covers `name`, normalized description, `source`, `invocation` and `complete`; initial catalog appended in `agent/pre-step` waterfall through the publisher queue before the first `user/message`; first catalog event of the session log is `initial: true`; complete empty discovery appends none.
- `/name`: `SkillInvocationService` registers on `user/message` using the channel's existing mode (`EventBus.modeOf`) or `emit`; resolves a leading `/name` from a string or first text block (continuing), skips host commands (`ctx.commands.has(name)`), unknown/excluded/non-user-invocable skills, and appends `developer/message` with `{ message: { id, role: "user", content }, source: { kind: "skill", name } }`; errors logged, never thrown into the turn.

## Proofs (verbatim results)

### Run unit (checks command)

```
NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/skills/skill-fs-provider-parity.test.ts tests/unit/core/skills/skill-registry-parity.test.ts tests/unit/core/skills/skill-catalog-parity.test.ts tests/unit/shared/settings/skill-preferences.test.ts --runInBand --verbose
```

Result: exit 0, 13 passed, 13 total.

```
PASS tests/unit/core/skills/skill-catalog-parity.test.ts
    ✓ [C7] lists only model-invocable skills sorted by name and normalizes and caps descriptions (3 ms)
    ✓ [C8] an incomplete snapshot adds the incomplete-discovery warning line
    ✓ [C11] an older skills/catalog-update payload without complete or initial reads as complete true and initial false (1 ms)
    ✓ [C27] escapes catalog descriptions and neutralizes only the skill envelope tags in skill bodies (1 ms)
    ✓ [C9] rejects a disable-model-invocation skill and omits it from the no-name catalog (6 ms)
PASS tests/unit/core/skills/skill-fs-provider-parity.test.ts
    ✓ [C1] scans the five filesystem roots by rank and keeps the workspace .harness root the write target (52 ms)
    ✓ [C2] parses invocation keys into all four combinations and defaults omitted policies (5 ms)
    ✓ [C3] skips an oversized file, an escaping symlink and a bad name with one warning each while a sibling loads (4 ms)
    ✓ [C4] reports an unreadable root as incomplete, lists other roots, retries the next read and marks a throwing provider incomplete (9 ms)
PASS tests/unit/core/skills/skill-registry-parity.test.ts
    ✓ [C29] ranks bundled 50, project 100, workflow 150, project-agents 200, custom 300, user 400 and user-agents 500, with first registered winning ties (18 ms)
PASS tests/unit/shared/settings/skill-preferences.test.ts
    ✓ [C20] an absent skills group reads as the defaults (1 ms)
    ✓ [C31] the skills limits accept the boundaries and reject one past them with field messages (2 ms)
    ✓ accepts a complete valid group
Tests:       13 passed, 13 total
```

### Run integration (checks command)

```
NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/skills-parity.test.ts --runInBand --verbose
```

Result: exit 0, 13 passed, 13 total (9.278 s).

```
PASS tests/integration/server/skills-parity.test.ts (9.278 s)
    ✓ [C21] invalid skills settings give 400 ValidationError and leave the stored document unchanged (206 ms)
    ✓ [C22] saving excludedSkills and a description cap changes the next catalog without restart and survives a server restart (934 ms)
    ✓ [C30] saving over 256 KiB and saving to a read-only layer are rejected with 400 ValidationError and write nothing (157 ms)
    ✓ [C32] customRoots lists and drops roots live and watch false stops change events (1155 ms)
    ✓ [C24] GET /skills/:name/source returns raw text and cuts a provider-listed 300 KiB file to 256 KiB of valid UTF-8 (156 ms)
    ✓ [C25] source endpoint rejects invalid names with 400 and unknown or excluded names with 404 (297 ms)
    ✓ [C26] foreign Host and Origin requests are refused and GET responses carry no CORS header (19 ms)
    ✓ [C28] GET /skills carries invocation for every skill (141 ms)
    ✓ [C6] the first request is preceded by one initial catalog and later turns or a restart append none (1002 ms)
    ✓ [C10] complete discovery with zero model-invocable skills appends no catalog, and removing every skill appends an empty catalog (779 ms)
    ✓ [C12] /review-pr now sends the literal text plus one durable user-role skill_content block that stays on later turns (395 ms)
    ✓ [C14] /nope, an excluded name and a user-invocable false skill each send plain text with no injection (663 ms)
    ✓ [C5] an excluded name is absent from the catalog and GET /skills, the skill tool returns unknown, and /name injects nothing (745 ms)
Tests:       13 passed, 13 total
```

### Run regression (C41)

```
NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/unit/core/skills/skill-catalog-publisher.test.ts tests/unit/core/tools/skill-tool.test.ts tests/unit/core/tools/skill-registry.test.ts tests/integration/core/skills --runInBand --verbose
```

Final result after `a3ee3726`: all skill suites pass (skills-tool-invalidation STEP 1, skills-catalog-republish, skills-self-update, skill-catalog-publisher, skill-tool, skill-registry). Earlier run before the ancestor-watch fix failed only:

```
Expected revision unchanged for a write outside the skill root to be 2 and received 3
```

and passed after the fix:

```
PASS tests/integration/core/skills-tool-invalidation.test.ts
    ✓ STEP 1 - fs_write creates a first-time SKILL.md and the base-bundle observer refreshes the catalog (1048 ms)
PASS tests/unit/core/tools/skill-registry.test.ts
    ✓ STEP 1 - catalog priority is project over custom over user for the same name (19 ms)
    ✓ STEP 2 - invalid skill names, layers and providers are rejected (3 ms)
    ✓ STEP 3 - disposing a provider removes its skills and is idempotent (3 ms)
    ✓ STEP 4 - save to the user layer makes a fresh skill visible in catalog and load (6 ms)
    ✓ STEP 5 - a real fs.watch reload reflects an added and edited SKILL.md without re-registering the provider (139 ms)
Tests:       6 passed, 6 total
```

### C42 regression suites

```
NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/settings-workspace-branding.test.ts tests/integration/server/cross-origin-write-rejection.test.ts tests/integration/core/agent-loop.test.ts tests/integration/server/boot-loop.test.ts tests/integration/server/session-fork.test.ts tests/integration/frontend/harness-agent-chat-transport.test.ts --runInBand
```

Result: exit 0, 6 suites passed, 26 tests passed.

### Build

- `npx tsc -p tsconfig.json --noEmit` — exit 0 (~10 s).
- `npx eslint src/core/skills src/core/tools/builtin/skill.tool.ts src/shared src/server/controllers/skills.controller.ts src/server/services src/plugins/builtin src/ui/agent src/ui/harness/right-panel` — exit 0 (~3 s).
- `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` — exit 2, only in neighbour untracked work: `plugins/files/src/ui/components/harness-workspace-files-tab/*` and `plugins/files/src/ui/transport/workspace-files.client.ts` (files-tab parity task). No error mentions a file of this lane. Must be rerun after the neighbour finishes.
- `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` — same neighbour errors only; rerun later.

## Deviations and flagged decisions

- `DECISION FLAGGED FOR REVIEW: defaultSkillRoots resolves the home directory as process.env.HOME first, then homedir() vs homedir() only` — in Jest the test process's `process.env` proxy does not reach native `homedir()`, so an isolated HOME could not isolate the `~/.agents/skills` root and the machine's real user skills leaked into tests. Production behaviour is identical (host `homedir()` reads HOME on POSIX); Windows without HOME falls back to `homedir()`.
- `DECISION FLAGGED FOR REVIEW: existing unit fixtures tests/unit/core/tools/skill-tool.test.ts and tests/unit/core/skills/skill-catalog-publisher.test.ts gained invocation: { modelInvocable: true, userInvocable: true } vs loosening SkillSummary.invocation to optional` — `every summary carries it` is the contract, so the fixtures match the new required shape; no behaviour changed.
- `DECISION FLAGGED FOR REVIEW: SkillsApiService gained loadUnexcluded() in the registry and was updated in A2 (files list assigns it to A3) vs leaving a save of an excluded name failing with 404` — the A1/A2 note requires saving an excluded name to still answer with the saved content; the addition is in the API lane file list and committed in A2.
- `DECISION FLAGGED FOR REVIEW: C22 passed in A2 on excludedSkills/persistence and was strengthened in A4 to assert initial catalog + cap 10 rendering vs pulling A4 publisher changes into A2` — kept the one-slice-one-commit order while making the final C22 proof cover the full check text.
- `DECISION FLAGGED FOR REVIEW: SkillCatalogPublisher renderers also filter non-model-invocable entries themselves (in addition to the publisher pre-filter) vs relying on callers` — C7 phrases the rule on the catalog listing; filtering in the renderer keeps direct calls and the tool honest.
- `DECISION FLAGGED FOR REVIEW: ancestor watchers filter events to the target root segment; concurrent ensureWatched calls are coalesced with pendingWatches` — discovered by C41 (unrelated sibling write bumped revision) and C32 (duplicate watchers leaked after configure/watcher start). This is in the separate fix commit `a3ee3726`.
- `DECISION FLAGGED FOR REVIEW: SkillInvocationService takes an optional isHostCommand predicate wired from ctx.commands.has(name) vs a commands-parity directory lookup` — commands-parity is not in this lane; `CommandRegistry.has` is the existing bundle-context command surface, and slice W can replace/extend the predicate when its command directory lands.

## Difficulties

- `fs.watch` recursive duplicate registration race and ancestor-watcher noise surfaced only in integration tests; fixed with `pendingWatches` + root filtering, and tests confirm clean Jest exit (no open handles).
- `C12`/`C14` initially matched the catalog prose `<skill_content>` instead of the injected `<skill_content name="...">` block; test matchers tightened to the envelope tag.

## Changed files

- `src/shared/skills/index.ts`, `src/shared/settings/skill-preferences.ts`, `src/shared/settings/index.ts`, `src/shared/settings/validation.ts`, `src/shared/index.ts`
- `src/core/skills/SkillFsProvider.ts`, `SkillRegistryService.ts`, `SkillCatalogPublisher.ts`, `SkillInvocationService.ts`
- `src/core/tools/builtin/skill.tool.ts`
- `src/plugins/builtin/base.bundle.ts`
- `src/server/services/SettingsService.ts`, `src/server/services/SkillsApiService.ts`, `src/server/controllers/skills.controller.ts`, `src/server/bootstrap.ts`
- `tests/unit/shared/settings/skill-preferences.test.ts`, `tests/unit/core/skills/skill-fs-provider-parity.test.ts`, `tests/unit/core/skills/skill-registry-parity.test.ts`, `tests/unit/core/skills/skill-catalog-parity.test.ts`, `tests/unit/core/tools/skill-tool.test.ts` (fixture), `tests/unit/core/skills/skill-catalog-publisher.test.ts` (fixture)
- `tests/integration/server/skills-parity.test.ts`
- `workdocs/ai/specs/features/skills-parity/plan.md`, `checks.md`, `REPORT.md` (first commit only; not edited afterwards)

## Documented symbols (doc comments added or updated)

- shared: `SKILL_NAME_PATTERN`, `isSkillName`, `SkillInvocationPolicy`, `DEFAULT_SKILL_INVOCATION_POLICY`, `SkillCatalogEntry`, `SkillSourceView`, `SkillTransport`, `SkillPreferences`, `DEFAULT_SKILL_PREFERENCES`, limit constants, `isAbsoluteSkillRoot`, `normalizeSkillPreferences`.
- core skills: `SkillLayer`, `SKILL_LAYERS`, `WRITABLE_SKILL_LAYERS`, `SKILL_LAYER_RANK`, `isSkillLayer`, `isWritableSkillLayer`, `SkillError`, `SkillSummary`, `SkillCandidate`, `SkillContent`, `SkillDiscoveryResult`, `SkillCatalogSnapshot`, `SkillProvider`, `normalizeSkillInvocation`, `SkillRegistryService` (`configure`, `preferences`, `isExcluded`, `snapshot`, `loadUnexcluded`, `save`), `SKILL_FILE_MAX_BYTES`, `SkillFsProviderConfig`, `SkillDefaultRoots`, `findSkillProjectRoot`, `defaultSkillRoots`, `SkillFsProvider` (constructor/discover/load/configure/save/watch), `SKILLS_CATALOG_UPDATE_EVENT`, `SKILL_INCOMPLETE_DISCOVERY_NOTICE`, `SkillCatalogRenderOptions`, `SkillCatalogUpdatePayload`, `normalizeSkillCatalogUpdate`, `normalizeCatalogDescription`, `digestSkillCatalog`, `renderInitialSkillCatalog`, `renderSkillCatalogUpdate`, `SkillCatalogPublisher` (`initialize`, `refreshAll`, `ensureInitial`, `seed`), `SkillInvocationDependencies`, `SkillInvocationService`.
- core tool: `neutralizeSkillEnvelope`, `renderSkillContent`, `SkillTool.execute` docs.
- server: `SettingsService` (`get`, `update`, `skills` dependency), `SkillsApiService.save`, `SkillsApiService.source`, `SkillsController.source`, `SkillsController.invoke`.

## Tokens

- planner: not available
- implementer (API): not available

STATUS: DONE
