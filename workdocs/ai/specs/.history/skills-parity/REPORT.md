# Skills parity report

**Base commit:** 87f56afe747fabbda03392969b279c63ac8d5745

## Playbook

`feature`, spec route. The plan and checks already existed; this run rebased them on the base commit, split
the work in lanes and wrote both prompts.

## Approval

- Plan, 2026-12-21: "commands-parity, hooks-parity, skills-parity e workspace-files-tab-parity pode aprovar".
- API part, relayed by the orchestrator: "as que eu aprovei, sim, sao coisas novas". The API slices are in the delivery.

Recommended options applied, not individually confirmed: OD-1 (line parser), OD-2 (no skill badge), OD-3 (new source
endpoint), OD-4 (settings take effect live), OD-5 (preview component in `src/ui/agent`), and the four rows of
`## Assumptions` in the plan.

## Rebase

| The spec said | At the base commit |
| --- | --- |
| register the preview through `right-panel.registration.ts` | that file is gone; the registry is `src/ui/harness/right-panel/harness-right-panel/right-panel.registry.ts`, and nothing outside the panel can open an entry |
| restyling the skill row is enough | the workspace chat groups tools, so the row never renders there (C33) |
| a sent `/name` is a chip | user messages have no `parts`, so the chat prints plain text (C34) |
| a GET with a foreign Origin gets 403 | Origin is checked on writes only (C26) |
| `Run fe` and `Build` commands | wrong paths and a missing `--rootDir .`; both corrected |

## Decision

- **Data shape:** one `SkillCatalogSnapshot { skills, complete }` in the registry, each skill with its `invocation`. Catalog, tool, `/name`, endpoints and menu are filters over it. Preferences are one validated `SkillPreferences` value pushed into the registry.
- One shape was obvious for each part, so no fix proposals were written.
- `DECISION FLAGGED FOR REVIEW: C26 asks for 403 on a foreign Host everywhere and on a foreign Origin for PUT only vs 403 for a foreign Origin on the GETs too, as the approved text said` - the server checks Origin on writes only (`src/server/bootstrap.ts:778`), for every route. Changing that is a global security change outside this spec. A foreign page still cannot read the answer: no CORS header is sent.
- `DECISION FLAGGED FOR REVIEW: a user-invoked skill is stored as the existing `developer/message` event with a user-role message vs a new event type vs changing only the request` - a second `user/message` would confuse fork, rewind and titles; changing only the request loses the skill on the next turn; a new type is a contract the owner did not approve.
- `DECISION FLAGGED FOR REVIEW: `<workspace>/.harness/skills` is still scanned, first and as write target, when the `.git` root is another folder vs only the `.git` root` - otherwise skills people already have there would vanish.
- `DECISION FLAGGED FOR REVIEW: `source` keeps `project`, `custom`, `user` and adds `project-agents`, `user-agents` vs renaming to the names of the Landing table` - stored rows and plugins use today's values. The ranks are the approved ones.
- `DECISION FLAGGED FOR REVIEW: C24 cuts a file that another provider lists vs a filesystem file` - AC 3 already skips a filesystem skill over 256 KiB, so it can never be cut.
- `DECISION FLAGGED FOR REVIEW: C19 accepts `var(--dcf-harness-*)` tokens or a `dark:` pair vs `dark:` pairs only` - the tokens change with the theme by themselves and are what these components use.
- `DECISION FLAGGED FOR REVIEW: the two setting lists are comma-separated text fields vs a new list editor` - this is how the Files settings edit lists; the kit has no list editor.
- `DECISION FLAGGED FOR REVIEW: the skill row and the `/name` chip are fixed in `chat-message` vs in the workspace chat or `AgentChatService`` - without it neither would show in the real chat, and the other two files belong to running tasks.
- `DECISION FLAGGED FOR REVIEW: the preview is hidden from the right-panel launcher vs a card that opens empty`.

## Slices

Two lanes. After B0 they touch disjoint files and can run in parallel, each in the order of its numbers.

| Order | Slice | Lane | Checks | Files it owns |
| --- | --- | --- | --- | --- |
| 1 | B0 shared contracts | API | C20, C31 | `src/shared/skills/`, `src/shared/settings/` (`index.ts`, `validation.ts` included), `src/shared/index.ts` |
| 2 | A1 discovery and policy | API | C1, C2, C3, C4, C29 | `src/core/skills/SkillFsProvider.ts`, `SkillRegistryService.ts`, `src/plugins/builtin/base.bundle.ts` |
| 3 | A2 settings on the server | API | C21, C22, C30, C32 | `src/server/services/SettingsService.ts`, `src/server/bootstrap.ts`, `SkillRegistryService.ts`, `SkillFsProvider.ts`, `skills.controller.ts` |
| 4 | A3 source endpoint | API | C24, C25, C26, C28 | `src/server/controllers/skills.controller.ts`, `src/server/services/SkillsApiService.ts` |
| 5 | A4 catalog | API | C6, C7, C8, C9, C10, C11, C27 | `src/core/skills/SkillCatalogPublisher.ts`, `src/core/tools/builtin/skill.tool.ts` |
| 6 | A5 `/name` | API | C5, C12, C14 | `src/core/skills/SkillInvocationService.ts`, `base.bundle.ts` |
| 2 | U1 skill row | client | C16, C17, C33 | `chat-skill-row/`, `chat-message/`, both i18n files |
| 3 | U2 source preview | client | C18, C19, C34, C35, C36, C38, C39, C40 | `chat-reference-text/`, `chat-message/`, `harness-skill-source-preview/`, `tokens/`, `services/`, `right-panel/`, `root-shell.component.ts`, `app.config.ts`, `harness-api.client.ts`, `WorkspacePageModel.ts` |
| 4 | U3 Skills settings section | client | C23, C37 | `SkillPreferencesSettings.*`, `plugin-settings.registry.ts`, both i18n files |
| 7 | F close | API | C41, C42, C43 | `PARITY.md`, `src/core/AGENTS.md` |
| last | W host commands and menu | client | C13, C15 | waits for commands-parity |

Client slices without the API slices:

| Slice | Works alone? | What the user sees |
| --- | --- | --- |
| U1 | yes | skill calls show as a `Skill` row with an `Instructions` card in the chat |
| U2 | partly | chips show, since `GET /skills` exists; the preview opens but reports a failure until A3 |
| U3 | partly | the section shows and saves, but nothing is validated by the server or applied until A2 |
| W | no | needs A5 and commands-parity |

## Throughput

- **Blocking first steps:** B0. The spec globs for the agent and right-panel specs, before the first client proof.
- **Independent workstreams:** the API lane and the client lane.
- **Shared mutable state:** the files under `## Shared files`; inside the API lane, `SkillRegistryService.ts`, so it runs in sequence.
- **Smallest safe decomposition:** two implementers after B0, one per lane; W later. One implementer in sequence also works.

## Waits for commands-parity

Only slice W (C13, C15). Everything else starts now. When commands-parity ships, its composer refuses a line whose name
is not in its catalogue (its AC 24), so a typed `/skill-name` would stop working until W lands. **W must land together
with, or right after, the commands-parity composer slice.**

## Shared files

| File | Slices | Also changed by |
| --- | --- | --- |
| `src/frontend/angular.json`, `src/frontend/tsconfig.spec.json` | U1, U2 | the test globs task, commands-parity, hooks-parity, workspace-files-tab-parity |
| `src/frontend/src/assets/i18n/en.json`, `pt.json` | U1, U2, U3 | browser, commands-parity, hooks-parity, workspace-files-tab-parity |
| `src/ui/agent/index.ts`, `src/ui/agent/tokens/`, `src/ui/agent/services/` | U2 (new files plus lines in `index.ts`) | live message ids (`AgentChatService.ts`, which this spec does not touch), commands-parity |
| `src/ui/agent/components/chat-message/` | U1, U2 | live message ids may (`src/ui/agent/**`) |
| `src/ui/harness/workspaces/harness-workspace-chat/` | W only | live message ids, commands-parity, workspace-files-tab-parity |
| `src/ui/harness/public-api.ts` | U2 | workspace-files-tab-parity |
| `src/ui/harness/right-panel/` | U2 | none of the four (files-tab leaves it alone) |
| `src/frontend/src/app/app.config.ts`, `services/harness-api.client.ts` | U2 | commands-parity |
| `src/frontend/src/app/pages/workspace/WorkspacePageModel.ts` | U2 (one import) | workspace-files-tab-parity |
| `src/frontend/src/app/pages/settings/plugin-settings.registry.ts` | U3 | hooks-parity |
| `src/shared/index.ts` | B0 | commands-parity |
| `src/plugins/builtin/base.bundle.ts`, `src/server/bootstrap.ts` | A1, A2, A5 | commands-parity (new built-in bundle) |
| `PARITY.md` | F | all four specs |
| integration suites | A slices add new files only | the integration suites task |

## State entries

Proposed for `workdocs/ai/specs/STATE.md`, not written there:

- Skill frontmatter keys are `disable-model-invocation` and `user-invocable`; omitted means invocable.
- Skill sources rank `project` 100, `project-agents` 200, `custom` 300, `user` 400, `user-agents` 500; lower wins; plugins keep their own rank.
- Skill settings live in `values.skills`: `catalogDescriptionMaxLength` (500, 3 to 2000), `excludedSkills` (200), `customRoots` (20, absolute), `watch` (`true`).
- `skills/catalog-update` gains `complete` and `initial`; a user-invoked skill is a `developer/message` with `source.kind: "skill"`.
- `GET /skills/:name/source` returns at most 256 KiB of a path a provider listed.
- The right panel is opened from outside with `requestRightPanelEntry(id)`.

## Live scenario

In `IMPLEMENTER-PROMPT.md`, "Live scenario".

## Baseline gates (at the base commit)

| Gate | Result | Time |
| --- | --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 | 5 s |
| `npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .` | exit 0 | 4 s |
| `npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .` | exit 0 | 5 s |
| eslint on the touched folders | exit 0 | 4 s |
| skill, projection and token unit suites | 7 suites, 70 tests passed | 5 s |
| `tests/integration/core/skills*`, `agent-loop`, `boot-loop`, `session-fork`, `settings-workspace-branding`, `cross-origin-write-rejection`, chat transport | 9 suites, 30 tests passed | 34 s |

HEAD moved during this run (other tasks commit here) and neighbours' uncommitted files were present, so
these were measured a few commits before the base commit above.

The agent component specs cannot run yet: no glob includes them, and the build fails with "not found in TypeScript
compilation". `TICKET-20-12-2026-04` measured them with the globs in place: the skill row, reference text and
message specs are not in its failure list. The full suite was not measured.

## Complexity

- Score: 8
- Justification: 43 checks in 11 slices, 5 one-way doors, core, server and client together, and a new event in every session that has a skill; no data migration and most parts already exist.

## Regression test

required: C41 (existing registry, tool, publisher and save tests) and C42 (agent loop, boot, fork, settings and chat transport suites), because a catalog event now enters ordinary sessions. Shared code changes, so the full suite runs once, detached, at the final head.

## Tokens

- planner: not available
- api: not available
- client: not available
- final (F): not available

## Implementation

Built in two parallel lanes and closed in slice F. Every check except slice W (`C13`, `C15`, which waits for `commands-parity`) is green with its proof.

### Commits

- API lane: `5576ed0` (B0 shared contracts), `8ae1097` (A1 discovery and policy), `cf2abe2` (A2 settings on the server), `369eaa1` (A3 source endpoint), `b73f3dd` (A4 initial catalog and invocation-aware skill tool), `d178f7e` (A5 `/name` invocation), `a3ee372` (watch fixes).
- Client lane: `635e89b` (spec globs), `3f175e6` (U1 skill row and ungrouped skill calls), `6f516b0` (U2 source preview, chips, right-panel request), `a5112b6` (U3 Skills settings section), `0d55883` (ignore stale right-panel requests at shell construction).
- Final (F): `76dae84` — `chat-reference-text` uses the library `ngx-decaf-button` for the interactive skill chip (keeps `tests/unit/frontend/harness-ui/b15-standards.test.ts` green) and `SkillPreferencesSettings` uses the `dcf-` model class `dcf-skills-settings-model` instead of `dcfh-`; plus the documentation commits closing `PARITY.md`, `AGENTS.md`, `workdocs/ai/specs/STATE.md` (AD-054..AD-059), `plan.md`, `checks.md` and this report.

### Implementation feedback

- What was built: see `evidence/API-REPORT.md` (API lane) and `evidence/CLIENT-REPORT.md` (client lane); F's live scenario and evidence are summarised in `evidence/FINAL-REPORT.md`.
- Deviations from the plan: `requestRightPanelEntry(id, data?)` takes optional data and `RightPanelEntry.showInLauncher: false` hides the `skill.source` entry from the launcher (AD-059); the settings lists are comma-separated text fields; the row highlight uses `animate-pulse`/`motion-reduce:animate-none`; the source preview's `loading`, `failed` and `truncated` screenshots were captured with Playwright route interception on the real app because a local source read is too fast to show loading and the UI truncated state needs a provider listing a file over 256 KiB.
- Difficulties: HEAD did not compile at the F dispatch because another task's files-tab move (`b9358be`) left a stale `HarnessWorkspaceFilesTab` export in `src/ui/harness/public-api.ts` and an orphaned `plugins/files/src/ui/components/harness-workspace-files-tab/*.spec.ts`; the live scratch build at HEAD `76dae84` applied only those two neighbour-owned adjustments to the scratch copy and reported them. The booted scenario needed `HARNESS__SANDBOX__MODE=danger-full-access` in the scratch server so the `shell` tool could hold the skill row in its running state, and `src/frontend/node_modules` had to be linked inside the scratch copy for the dev server to serve its assets.
- Points needing attention: the default-enabled `@decaf-ts/harness-open-with` package is not installed in the local `node_modules` (404 `/open-with/apps`), and the frontend probes `/terminal/interactions` and `/providers/default` (404s) when those plugins are absent; the live run filtered those unrelated 404s and the injected preview failures and saw no error from the skills surface. `HARNESS__TOOLS__WORKSPACE_ROOT` must point at the workspace whose skills should be discovered because `SkillFsProvider` is boot-scoped, not per-session.
- Live scenario: all seven steps held on the real workspace chat and Settings screen (catalogs, skill row states, `/name` chip, right-panel preview at 1440 and 390 px, plain `/nope`, Skills save/reload/exclusion and restart without a second initial catalog); evidence and screenshots are under `evidence/`.
