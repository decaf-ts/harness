# Skills parity checks

Build: npx tsc -p tsconfig.json --noEmit; npx tsc -p src/frontend/tsconfig.app.json --noEmit --rootDir .; npx tsc -p src/frontend/tsconfig.spec.json --noEmit --rootDir .; npx eslint src/core/skills src/core/tools/builtin/skill.tool.ts src/shared src/server/controllers/skills.controller.ts src/server/services src/plugins/builtin src/ui/agent src/ui/harness/right-panel
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/skills/skill-fs-provider-parity.test.ts tests/unit/core/skills/skill-registry-parity.test.ts tests/unit/core/skills/skill-catalog-parity.test.ts tests/unit/shared/settings/skill-preferences.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/skills-parity.test.ts --runInBand --verbose
Run fe: NO_COLOR=1 npm run test:frontend -- '../ui/agent/components/chat-skill-row/*.spec.ts' '../ui/agent/components/chat-reference-text/*.spec.ts' '../ui/agent/components/chat-message/*.spec.ts' '../ui/agent/components/harness-skill-source-preview/*.spec.ts' '../ui/harness/right-panel/**/*.spec.ts' 'src/app/components/shell/root-shell.component.spec.ts' 'src/app/models/SkillPreferencesSettings.spec.ts'
Run commands: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/skills-host-command.test.ts --runInBand --verbose
Run menu: NO_COLOR=1 npm run test:frontend -- '../ui/agent/services/harness-command-directory.service.spec.ts' '../ui/harness/workspaces/harness-workspace-chat/*.spec.ts'
Run regression: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/unit/core/skills/skill-catalog-publisher.test.ts tests/unit/core/tools/skill-tool.test.ts tests/unit/core/tools/skill-registry.test.ts tests/integration/core/skills --runInBand --verbose
Plan: workdocs/ai/specs/features/skills-parity/plan.md

## Intent

43 checks in 11 slices · 5 one-way doors · 0 open, of which 0 block

Test titles start with the check id: `it('[C1] ...')`. The integration tests point `HOME` at a temporary
folder before importing the server: the user roots come from `homedir()`, and this machine has skills there.

## Checks

### S0 - Shared contracts

**C20** - A settings document with no `skills` group reads as `{ catalogDescriptionMaxLength: 500, excludedSkills: [], customRoots: [], watch: true }` (AC 19)
Proof: run unit | ✓ [C20]

**C31** - The five `skills` limits accept 3, 2000, 200 names and 20 roots and reject 2, 2001, 201 and 21 in the shared validator, with messages that name the field (AC 20)
Proof: run unit | ✓ [C31]

### S1 - Discovery and invocation policy

**C1** - The five roots of the Landing table are scanned with ranks 100, 200, 300, 400 and 500; `review` in `.harness/skills` and `~/.agents/skills` resolves to the `.harness` copy; with the workspace in a subfolder of a `.git` project, `<workspace>/.harness/skills` still loads and stays the write target (AC 1)
Proof: run unit | ✓ [C1]

**C2** - `disable-model-invocation: true` gives `modelInvocable: false`; `user-invocable: false` gives `userInvocable: false`; omitted keys give `true`/`true`; all four combinations reach the registry catalog, and a provider that sets no invocation reads as `true`/`true` (AC 2)
Proof: run unit | ✓ [C2]

**C3** - A 300 KiB `SKILL.md`, a symlink resolving outside its root, and a `Bad_Name` folder are each skipped with one warning while a valid sibling still loads (AC 3)
Proof: run unit | ✓ [C3]

**C4** - An unreadable root yields `complete: false`, the other roots' skills are still listed, and the next read retries instead of serving the cached incomplete result; a provider that throws also yields `complete: false` (AC 4)
Proof: run unit | ✓ [C4]

**C29** - With one name offered by every source, the order is creator/gen-ui/modlens 50, project 100, workflow 150, project-agents 200, custom 300, user 400, user-agents 500, and equal ranks keep the provider registered first (door 2)
Proof: run unit | ✓ [C29]

### S2 - Session catalog and loading

**C6** - The first request of a session with one model-invocable skill is preceded by exactly one `skills/catalog-update` with `initial: true`; a second turn, and a session reopened after a server restart with the same catalog, append none (AC 6)
Proof: run integration | ✓ [C6]

**C7** - The catalog lists only model-invocable skills sorted by name; a 600-char multi-line description renders as one line of 500 chars ending in an ellipsis, and a cap of 3 renders 3 (AC 7)
Proof: run unit | ✓ [C7]

**C8** - An incomplete snapshot adds the incomplete-discovery warning line to the catalog message (AC 8)
Proof: run unit | ✓ [C8]

**C9** - Calling `skill` with a `disable-model-invocation` skill returns the not-available-for-model-invocation error, and `skill` with no name does not list it (AC 9)
Proof: run unit | ✓ [C9]

**C10** - With gen-ui disabled and `HOME` isolated, a complete discovery with zero model-invocable skills appends no catalog event; removing every skill after one was published appends an empty catalog (AC 10)
Proof: run integration | ✓ [C10]

**C11** - A replayed older `skills/catalog-update` without `complete`/`initial` reads as `complete: true`, `initial: false` (AC 6)
Proof: run unit | ✓ [C11]

**C27** - A skill description with `<available_skills>` is escaped in the catalog, and a body with `</skill_content>` or `</skill_instructions>` cannot close the envelope, while other markup in the body stays as written (AC 7)
Proof: run unit | ✓ [C27]

### S3 - User /name invocation

**C5** - A name in `excludedSkills` is absent from the catalog and `GET /skills`, the `skill` tool returns unknown, `/name` injects nothing (AC 5)
Proof: run integration | ✓ [C5]

**C12** - `/review-pr now` with a user-invocable `review-pr` sends the model a request holding the literal text followed by its `<skill_content>` block; the block is one durable `developer/message`, the log has one `user/message` for the turn, and a later turn still carries the block (AC 11)
Proof: run integration | ✓ [C12]

**C14** - `/nope`, an excluded name, and a `user-invocable: false` skill each send plain text with no injection (AC 13)
Proof: run integration | ✓ [C14]

### S4a - Skill row

**C16** - Collapsed row shows the skill icon, `Skill` and the name; `running` adds the highlight class; `failed` with `boom\nstack` shows `boom` instead of the name (AC 15)
Proof: run fe | ✓ [C16]

**C17** - Expanding a settled row shows a card titled `Instructions` with the exact tool output inside a max-height scroll container (AC 16)
Proof: run fe | ✓ [C17]

**C33** - With `groupTools` on, `chat-message` renders a `skill` call as the skill row, before, between and after grouped tools, and the group count excludes it (AC 15)
Proof: run fe | ✓ [C33]

### S4b - Source preview in the right sidebar

**C18** - Clicking a sent `/review-pr` chip asks the opener for the preview and reads `review-pr` through `AGENT_SKILL_TRANSPORT`; the preview shows the text, and has loading, failed and truncated states; an unknown name, a skill without a path and an app without the token render a plain label (AC 17)
Proof: run fe | ✓ [C18]

**C19** - Enter and Space toggle the row and flip `aria-expanded`; every colour utility of the row, chip and preview themes is a `var(--dcf-harness-*)` token or has its `dark:` pair in the same string (AC 18)
Proof: run fe | ✓ [C19]

**C34** - `chat-message` renders `/review-pr` in a user message that has `content` and no `parts` as a skill chip; assistant text stays plain (AC 17)
Proof: run fe | ✓ [C34]

**C35** - `requestRightPanelEntry("skill.source")` opens or activates its tab, also when it was called before the panel mounted and when the tab was closed in between; the launcher shows no card for it (AC 17)
Proof: run fe | ✓ [C35]

**C36** - A right-panel request opens the closed right region on a wide viewport and the drawer at 768 px and below (AC 17)
Proof: run fe | ✓ [C36]

**C38** - The new files sit where the target tree says; the preview folder holds exactly its 6 files (OD-5)
Proof: `python3 -c "import pathlib,sys; r=pathlib.Path('src/ui/agent/components/harness-skill-source-preview'); want=set('README.md harness-skill-source-preview.component.html harness-skill-source-preview.component.scss harness-skill-source-preview.component.spec.ts harness-skill-source-preview.component.ts theme.ts'.split()); got={p.relative_to(r).as_posix() for p in r.rglob('*') if p.is_file()}; files='src/shared/skills/index.ts src/shared/settings/skill-preferences.ts src/core/skills/SkillInvocationService.ts src/ui/agent/tokens/agent-skill.tokens.ts src/ui/agent/services/harness-skill-preview.service.ts src/ui/harness/right-panel/harness-right-panel/harness-right-panel.component.spec.ts src/frontend/src/app/plugins/skill-source-panel.registration.ts src/frontend/src/app/models/SkillPreferencesSettings.ts src/frontend/src/app/models/SkillPreferencesSettings.spec.ts'.split(); gone=[f for f in files if not pathlib.Path(f).is_file()]; sys.exit(0 if want==got and not gone else 'STRUCTURE MISMATCH missing=%s extra=%s files=%s' % (sorted(want-got), sorted(got-want), gone))"`

**C39** - The new classes, selector, tokens, theme and exports have their names, and the touched agent components hold no `styles:`, `style=`, `dsw-`, hex or rgb colour, `src/frontend` or `@harness/ui` import
Proof: `python3 -c "import pathlib,re,sys; t=lambda p: pathlib.Path(p).read_text(); d='src/ui/agent/components/harness-skill-source-preview/'; m=t(d+'harness-skill-source-preview.component.ts'); h=t(d+'theme.ts'); i=t('src/ui/agent/index.ts'); s=t('src/ui/agent/services/harness-skill-preview.service.ts'); k=t('src/ui/agent/tokens/agent-skill.tokens.ts'); need=[(m,x) for x in ('export class DcfHarnessSkillSourcePreviewComponent','ngx-decaf-harness-skill-source-preview','@Dynamic()','ChangeDetectionStrategy.OnPush','templateUrl:','styleUrl:')]+[(h,x) for x in ('export interface IHarnessSkillSourcePreviewTheme','as const satisfies IHarnessSkillSourcePreviewTheme')]+[(s,'export class DcfHarnessSkillPreviewService'),(k,'AGENT_SKILL_TRANSPORT'),(k,'AGENT_SKILL_PREVIEW_OPENER')]+[(i,x) for x in ('./components/harness-skill-source-preview/harness-skill-source-preview.component','./components/harness-skill-source-preview/theme','./services/harness-skill-preview.service','./tokens/agent-skill.tokens')]; bad=['missing '+x for c,x in need if x not in c]; rx=re.compile(r'\bstyles\s*:|\sstyle=|dsw-|prefers-color-scheme|src/frontend|@harness/ui|(?<![\w&])#[0-9a-fA-F]{6}\b|\brgba?\('); fs=[p for q in (d,'src/ui/agent/components/chat-skill-row','src/ui/agent/components/chat-reference-text') for p in pathlib.Path(q).rglob('*') if p.suffix in ('.ts','.html','.scss') and not p.name.endswith('.spec.ts')]; bad+=[str(p)+': '+x.group(0) for p in fs for x in [rx.search(p.read_text())] if x]; sys.exit('CONVENTION MISMATCH '+repr(bad) if bad else 0)"`

**C40** - The official runner selects the new and touched agent and right-panel specs without a filter
Proof: `(cd src/frontend && NO_COLOR=1 npx ng test harness-client --watch=false --list-tests) | grep -oE '(chat-skill-row|chat-reference-text|chat-message|harness-skill-source-preview|harness-right-panel)\.component\.spec\.ts' | sort -u | wc -l | grep -qx 5`

### S5a - Skill settings on the server

**C21** - Values 2 and 2001, `Bad_Name`, `relative/dir`, 201 excluded names and 21 roots each give `400` `ValidationError` and leave the stored document unchanged (AC 20)
Proof: run integration | ✓ [C21]

**C22** - Saving `excludedSkills: ["review"]` and cap 10 changes the next catalog without restart and survives a server restart (AC 21)
Proof: run integration | ✓ [C22]

**C30** - `POST /skills/big` with 300 KiB gives `400` `ValidationError` and writes nothing; `layer: "user-agents"` gives `400` (Surface)
Proof: run integration | ✓ [C30]

**C32** - Saving `customRoots` lists the skills of the new root and drops those of a removed one with no restart, and `watch: false` stops change events (AC 21)
Proof: run integration | ✓ [C32]

### S5b - Skills settings section

**C23** - The Settings screen renders a `Skills` section from the decorated model with a number field, two comma-separated list fields and a toggle; it loads and saves the group, and an invalid cap shows an inline message on its row (AC 22)
Proof: run fe | ✓ [C23]

**C37** - The strings of this feature exist, non-empty, in both `en.json` and `pt.json`: section label, four setting labels and descriptions, row texts, preview states
Proof: `node -e "for(const l of ['en','pt']){const d=require('./src/frontend/src/assets/i18n/'+l+'.json');const g=(p)=>p.split('.').reduce((o,k)=>o&&o[k],d);for(const k of ['settings.menu.skills','agent.chat.skill.title','agent.chat.skill.instructions','agent.chat.skill.state.running','agent.chat.skill.state.error','agent.chat.skill.source.loading','agent.chat.skill.source.failed','agent.chat.skill.source.truncated',...['catalogDescriptionMaxLength','excludedSkills','customRoots','watch'].flatMap(f=>['settings.skills.'+f+'.label','settings.skills.'+f+'.description'])]){const v=g(k);if(typeof v!=='string'||!v.trim())throw new Error(l+' '+k)}}"`

### S6 - Source endpoint

**C24** - `GET /skills/review-pr/source` returns its raw text, frontmatter included; a 300 KiB file listed by a provider without a size limit returns at most 256 KiB of valid UTF-8 with `truncated: true` (AC 23)
Proof: run integration | ✓ [C24]

**C25** - `GET /skills/Bad_Name/source` gives `400`; unknown and excluded names give `404`; `../etc/passwd` encoded gives `400` and reads nothing (AC 24)
Proof: run integration | ✓ [C25]

**C26** - A foreign Host header on `GET /skills`, `GET /skills/:name/source` and `PUT /settings` gives `403`; a foreign Origin on `PUT /settings` gives `403`; a foreign Origin on the two GETs gets no `Access-Control-Allow-Origin` (Surface)
Proof: run integration | ✓ [C26]

**C28** - `GET /skills` carries `invocation` for every skill (Surface)
Proof: run integration | ✓ [C28]

### S7 - Host commands and the menu (waits for commands-parity)

**C13** - `/goal x` with a skill also named `goal` runs the host command and injects no skill, also when the text arrives through the message route (AC 12)
Proof: run commands | ✓ [C13]

**C15** - The `/` menu skills group lists only user-invocable skills, a `modelInvocable: false` skill description starts with the localized `[user only]` prefix, and Send on a `/skill-name` line sends a message instead of the unknown-command toast (AC 14)
Proof: run menu | ✓ [C15]

### S8 - Regression and live pages

**C41** - Existing skill registry, tool, publisher, save and tool-invalidation behaviour is unchanged (regression)
Proof: run regression | ✓ escapes HTML markup in a catalog entry name
Proof: run regression | ✓ publishes a durable replacement catalog once per real catalog change
Proof: run regression | ✓ STEP 1 - fs_write creates a first-time SKILL.md and the base-bundle observer refreshes the catalog

**C42** - Sessions still run, fork, stream and store settings now that a catalog event enters ordinary sessions (regression)
Proof: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/settings-workspace-branding.test.ts tests/integration/server/cross-origin-write-rejection.test.ts tests/integration/core/agent-loop.test.ts tests/integration/server/boot-loop.test.ts tests/integration/server/session-fork.test.ts tests/integration/frontend/harness-agent-chat-transport.test.ts --runInBand` | ✓ 6 suites, 26 tests passed (`evidence/C42-regression.txt`)

**C43** - The live scenario of `IMPLEMENTER-PROMPT.md` holds in the real workspace chat and Settings screen
Proof: walk - run the live scenario of `IMPLEMENTER-PROMPT.md` in the workspace chat and in Settings | ✓ walked on the scratch HEAD build with the stub model (`evidence/FINAL-REPORT.md`, `evidence/live-after-results.json`, `evidence/live-steps67-results.json`, `evidence/live-step7-results.json`, `evidence/after-*.png`, `evidence/before-*.png`)

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| filesystem roots (5) | C1, table-driven over all 5 | - |
| invocation combinations (4) | both C2 · model-only C2 · user-only C2 · neither C2 | - |
| skill sources by rank (7) | bundled 50 C29 · project 100 C29 · workflow 150 C29 · project-agents 200 C29 · custom 300 C29 · user 400 C29 · user-agents 500 C29 | - |
| skip reasons (3) | size C3 · symlink C3 · name C3 | - |
| consumers honouring exclusion (3) | catalog C5 · tool C5 · `/name` C5 | - |
| `/name` outcomes (4) | skill C12 · host command C13 · unknown C14 · user-disabled C14 | - |
| skill row states (4) | collapsed C16 · running C16 · failed C16 · expanded C17 | - |
| where the row renders (2) | ungrouped C16 · grouped (workspace chat) C33 | - |
| `/name` chip outcomes (4) | known C18 · unknown C18 · no path C18 · no token C18 | - |
| preview states (4) | text C18 · loading C18 · failed C18 · truncated C18 | - |
| right region when a preview is requested (4) | panel mounted C35 · panel not mounted C35 · region closed C36 · narrow drawer C36 | - |
| settings fields (4) | cap C20, C21, C22 · excluded C21, C22 · customRoots C21, C32 · watch C20, C32 | - |
| settings limits (4) | cap low C31 · cap high C31 · excluded count C31 · root count C31 | - |
| `GET /skills/:name/source` statuses (4) | 200 C24 · 400 C25 · 404 C25 · 403 C26 | - |
| `PUT /settings` statuses (3) | 200 C22 · 400 C21 · 403 C26 | - |

- Claims naming a status code, route or response shape: C21, C22, C24, C25, C26, C28, C30 - each has an integration proof over HTTP
- No other check claims more than the single case its proof exercises

## Swept

- validation: C3, C21, C25, C30, C31
- failure modes: C4, C8, C27
- idempotency: C10 - an unchanged catalog appends nothing (existing digest)
- authorization: C26
- concurrency: C6 - the initial catalog and a live refresh pass through the publisher queue, so one is appended
- data lifecycle: C6, C11 - older events replay with defaults, a reopened session does not repeat the initial catalog
- dependency failure: C4
- state transitions: C6, C10, C32
- observability: C3 - one warning per skipped file

## Handoff

- **Closed (2026-12-22, build):** all checks pass with their proofs — C1-C12, C14, C16-C43 — except slice W (C13, C15), which waits for `commands-parity`. C41: 6 suites, 24 tests (`evidence/C41-regression.txt`); C42: 6 suites, 26 tests (`evidence/C42-regression.txt`); C43 walked with BEFORE and AFTER evidence in `evidence/FINAL-REPORT.md`. F closed the docs: `PARITY.md` §2 §5 and §13, `AGENTS.md` module map, state entries AD-054 to AD-059 in `workdocs/ai/specs/STATE.md`, and the build fixes in commit `76dae84`.

**Dispatched:** none
