# Skills parity — slice F final report

**Branch:** `spec/terminal-plugin-owned-ui`
**Base dispatch head:** `e7c0184` (did not compile — see Build note)
**Final head:** `9232c5c8` (docs close; code fixes at `76dae84`)

## What was done

### 1. Code fixes

- `src/ui/agent/components/chat-reference-text/` — the interactive skill chip now uses the library
  `ngx-decaf-button` (`unstyled`, native `<button>` inside, `ariaLabel` = raw token, host `title`,
  `data-slot="chip"`, `data-interactive="true"`, `data-reference-kind="skill"`, style slots
  `theme.chip` + `theme.chips.skill` + `theme.chipAction`, `(clickEvent)` opens the preview) in place
  of a native `<button>`. Every unknown name, pathless skill and app without the tokens still renders
  the plain `<span>` chip. Spec and README updated. `tests/unit/frontend/harness-ui/b15-standards.test.ts`
  now passes (9/9; native-element rule green).
- `src/frontend/src/app/models/SkillPreferencesSettings.ts` — model class changed from
  `dcfh-skills-settings-model` to `dcf-skills-settings-model` (the `dcf-` prefix rule).
- Commit `76dae84` (`DECAF-895 fix(skills): library chip button and dcf- model class`).

### 2. Regression proofs (C41, C42)

Scratch copy: `/tmp/claude-1000/s/495706334736/scratchpad/skillsF.ZK8Zyy`, `git archive HEAD` at
`76dae84` (same code as final head), `node_modules` and `src/frontend/node_modules` linked with
`ln -sfn`, `npm run build` run inside the scratch copy.

- **C41 — `evidence/C41-regression.txt`**: 6 suites, 24 tests passed. Named proofs present:
  `✓ escapes HTML markup in a catalog entry name`, `✓ publishes a durable replacement catalog once
  per real catalog change`, `✓ STEP 1 - fs_write creates a first-time SKILL.md and the base-bundle
  observer refreshes the catalog`.
- **C42 — `evidence/C42-regression.txt`**: 6 suites, 26 tests passed (first attempt failed only
  because the fresh scratch had no `lib/` build for `session-fork.test.ts`; after `npm run build` in
  the scratch it passed).

### 3. Live scenario (C43)

Real Angular app at the scratch HEAD build (`ng serve`, API `node bin/server.cjs`), mock LLM stub
`evidence/model-stub.cjs` (OpenAI-compatible SSE; writes every request body under
`evidence/requests/req-NNN.json`), isolated `HOME`, `HARNESS__HOME`, `PERSISTENCE__ROOT`, own free
loopback ports (no 3080/3480/4210/8130), workspace `/tmp/.../live/workspace` with
`.harness/skills/review-pr` (80-line body), `.agents/skills/only-user`
(`disable-model-invocation: true`), `.agents/skills/only-model` (`user-invocable: false`) and a
300 KiB `huge` skill. `PLUGINS__DISABLED__0=@decaf-ts/harness-genui`; `HARNESS__TOOLS__WORKSPACE_ROOT`
pointed at the live workspace; `HARNESS__SANDBOX__MODE=danger-full-access` (scratch only, so the
`shell` tool can hold the skill row in its running state).

Results (`evidence/live-after-results.json`, `live-steps67-results.json`, `live-step7-results.json`):

1. `hello` → first request `req-001.json` holds one catalog with `only-model` and `review-pr` only
   (no `only-user`, no 300 KiB skill; server log has the 307267-byte skip warning).
2. Answer's `skill` call shows as a `Skill` row with `review-pr` (`state: ok`, label `Skill`, outside
   tool groups). Expanded with the mouse: `Instructions` header, full tool output (92 lines),
   `scrolls: true`. Enter collapses (`aria-expanded=false`), Space expands (`aria-expanded=true`).
   Running state captured while a second `shell` tool held the batch (`data-state=running`,
   `data-running=true`); failed state captured with an unknown skill (`data-state=error`, first error
   line in the name slot, `data-error=true`).
3. `/review-pr now` → one user bubble and a real chip (`aria-label=/review-pr`); `req-003.json` holds
   the literal `/review-pr now` user message and exactly one `<skill_content name="review-pr">`
   block.
4. With the right region closed (`data-right=closed`), clicking the chip opens the region and the
   `skill.source` tab showing the raw source (`name: review-pr`, `# Review PR`); works at 390 px
   (`data-drawer=open`) and with keyboard only (focus chip + Enter; focused element is the chip).
   Clicking another chip (`/only-user`) while the tab is open updates the preview to `only-user`.
5. `/nope` → plain `<span>` chip (`isButton=false`), reply `Model reply: /nope`; `req-005.json`
   ends with `/nope` and adds no `<skill_content>` block.
6. Settings → Skills: invalid cap `1` shows the inline row message `* The minimum value for this
   field is 3.` and stores nothing (before save: defaults). Cap `10`, excluded `review-pr`: PUT 200,
   stored `{catalogDescriptionMaxLength:10, excludedSkills:["review-pr"], customRoots:[], watch:true}`,
   survived page reload; the session gained a replacement catalog (`initial:false`, names
   `["only-model"]`) and `req-010.json` carries the new catalog message without `review-pr`.
7. Server restarted on the same persistence root: same session accepted `after-restart`;
   `skills/catalog-update` events before and after are identical — initial catalog count `1` before
   and after (`sameCatalogEvents: true`).

No console error from the skills surface. The only browser console errors were unrelated scratch
404s (missing default `@decaf-ts/harness-open-with` package, `/providers/default`,
`/terminal/interactions` quiet probe, a transient `GET /sessions/<new>` race) and the deliberate
500/source-failure injected for the failed-preview screenshot.

Screenshots (all under `evidence/`):

- **BEFORE** (scratch built from `8ae1097`, the parent of the first client-lane commit): wide
  light `before-chat-skill-call-wide-light.png` and `before-chat-sent-name-wide-light.png`; dark
  `before-chat-wide-dark.png`; 390 px light/dark `before-chat-390-light.png`,
  `before-chat-390-dark.png`. At the base the workspace chat renders the `skill` call as a generic
  tool row (0 skill rows, 0 tool groups) and `/review-pr now` as a plain paragraph (0 chips).
- **AFTER**: `after-skill-row-{collapsed,expanded}-wide-light.png`,
  `after-skill-row-running-wide-light.png`, `after-skill-row-failed-wide-light.png`,
  `after-skill-row-{expanded,failed}-wide-dark.png`, `after-name-chip-wide-light.png`,
  `after-name-nope-wide-light.png`, `after-preview-text-wide-{light,dark}.png`,
  `after-preview-keyboard-focus-wide-light.png`, `after-preview-drawer-390-{light,dark}.png`,
  `after-preview-{loading,failed,truncated}-wide-light.png`,
  `after-settings-skills-normal-wide-{light,dark}.png`,
  `after-settings-skills-invalid-wide-{light,dark}.png`,
  `after-settings-skills-saved-wide-light.png`,
  `after-transcript-wide-dark.png`, `after-transcript-excluded-wide-light.png`,
  `after-transcript-after-restart-wide-light.png`.
  New surfaces have no BEFORE (chip, preview, Skills section); the old workspace chat never rendered
  a dedicated skill row, which is the defect fixed by C33. The preview `loading`, `failed` and
  `truncated` screenshots were taken on the real app with Playwright route interception on
  `GET /skills/*/source` (a local read is too fast to photograph loading, and a truncated response
  needs a provider listing a file over 256 KiB).

### 4. Documentation

- `PARITY.md`: skill row and `skills/catalog-update` row updated; new §13 "Skills parity with dsh"
  (added backend/client surface, divergences, not-ported/dropped items, deferred slice W).
- `AGENTS.md`: module map lines for `core/skills/` and `src/ui/agent/` updated; no architecture
  change beyond the skill invocation service and preview surface already in the plan.
- `workdocs/ai/specs/STATE.md`: AD-054 (frontmatter keys), AD-055 (roots/ranks), AD-056 (settings
  group), AD-057 (`skills/catalog-update` fields + `developer/message` skill source), AD-058
  (`GET /skills/:name/source`), AD-059 (`requestRightPanelEntry` + `showInLauncher`).
- `workdocs/ai/specs/features/skills-parity/plan.md`: implementation status appended; criteria and
  doors unchanged.
- `workdocs/ai/specs/features/skills-parity/checks.md`: C42/C43 proof results and a Handoff closure
  entry; slice W (C13, C15) remains open for commands-parity.
- `workdocs/ai/specs/features/skills-parity/REPORT.md`: `## Implementation` section with commits,
  feedback, deviations, difficulties and live result; token lines added.
- Commit `9232c5c8` (`DECAF-895 docs(skills): close skills parity docs and state entries`).

## Gates (run at the scratch HEAD copy)

- `Run fe` (7 spec files): **7 files passed, 97 tests passed** — `evidence/FINAL-fe-run.txt`.
- `C40`: `ng test harness-client --watch=false --list-tests` lists all five spec names
  (`chat-skill-row`, `chat-reference-text`, `chat-message`, `harness-skill-source-preview`,
  `harness-right-panel`) — `evidence/C40-list-tests.txt`.
- `b15-standards.test.ts`: **9/9 passed** — `evidence/FINAL-b15-standards.txt`.
- `npx tsc -p tsconfig.json --noEmit`: exit 0; `npx tsc -p src/frontend/tsconfig.app.json --noEmit
  --rootDir .`: exit 0 — `evidence/FINAL-typecheck.txt`.
- `npx eslint src/ui/agent src/ui/harness/right-panel`: exit 0 — `evidence/FINAL-eslint.txt`.
- Not run: full suite (per instructions), slice W checks (deferred).

## Build note (neighbour work)

At the dispatch head `e7c0184` (and at `76dae84`), `src/ui/harness/public-api.ts` still exported the
deleted `HarnessWorkspaceFilesTab` from another task's files-tab move (`b9358be`), and
`src/frontend/tsconfig.spec.json` included the moved
`plugins/files/src/ui/components/harness-workspace-files-tab/*.spec.ts`, whose relative imports were
broken at that commit. The working tree carried other tasks' uncommitted fixes; to test HEAD without
touching their files, the scratch copy applied exactly two scratch-only adjustments: removed that
one stale export line from the scratch `public-api.ts`, and added that one spec glob to the scratch
`tsconfig.spec.json` `exclude`. No repository file from the other task was modified or committed by
this slice. The live scenario used the last compiling HEAD code (`76dae84`) with those two scratch
adjustments; the final docs commit `9232c5c8` changes documentation only.

## Tokens

- final (slice F): not available

STATUS: DONE
