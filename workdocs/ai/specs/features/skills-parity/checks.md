# Skills parity checks

Build: npx tsc -p tsconfig.json --noEmit && (cd src/frontend && npx tsc -p tsconfig.app.json --noEmit) && npx eslint src/core/skills src/core/tools/builtin/skill.tool.ts src/shared/settings src/server/controllers/skills.controller.ts src/ui/agent
Run unit: NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/skills/skill-fs-provider-parity.test.ts tests/unit/core/skills/skill-registry-parity.test.ts tests/unit/core/skills/skill-catalog-parity.test.ts tests/unit/shared/settings/skill-preferences.test.ts --runInBand --verbose
Run integration: NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/skills-parity.test.ts --runInBand --verbose
Run fe: npm run test:frontend -- 'src/ui/agent/components/chat-skill-row/chat-skill-row.component.spec.ts' 'src/ui/agent/components/chat-reference-text/chat-reference-text.component.spec.ts' 'src/frontend/src/app/models/SkillPreferencesSettings.spec.ts'
Plan: workdocs/ai/specs/features/skills-parity/plan.md

## Intent

27 checks in 6 slices · 5 one-way doors · 5 open, of which 0 block

## Checks

### S1 - Discovery and invocation policy

**C1** - `review` present in `.harness/skills` and `~/.agents/skills` resolves to the `.harness` copy; all five roots are scanned with ranks 100, 200, 300, 400, 500 (AC 1)
Proof: run unit | ✓ C1 review present in .harness/skills and ~/.agents/skills resolves to the

**C2** - `disable-model-invocation: true` gives `modelInvocable: false`; `user-invocable: false` gives `userInvocable: false`; omitted keys give `true`/`true`; all four combinations survive `GET /skills` (AC 2)
Proof: run unit | ✓ C2 disable-model-invocation: true gives modelInvocable: false; user-invoc

**C3** - A 300 KiB `SKILL.md`, a symlink resolving outside its root, and a `Bad_Name` folder are each skipped with one warning while a valid sibling still loads (AC 3)
Proof: run unit | ✓ C3 A 300 KiB SKILL.md, a symlink resolving outside its root, and a Bad_Na

**C4** - An unreadable root yields `complete: false` and the other roots' skills are still listed (AC 4)
Proof: run unit | ✓ C4 An unreadable root yields complete: false and the other roots' skills

**C5** - A name in `excludedSkills` is absent from the catalog, the `skill` tool returns unknown, `/name` injects nothing (AC 5)
Proof: run integration | ✓ C5 A name in excludedSkills is absent from the catalog, the skill tool re

### S2 - Session catalog and loading

**C6** - The first request of a session with one model-invocable skill is preceded by exactly one `skills/catalog-update` with `initial: true` (AC 6)
Proof: run integration | ✓ C6 The first request of a session with one model-invocable skill is prece

**C7** - The catalog lists only model-invocable skills sorted by name; a 600-char multi-line description renders as one line of 500 chars ending in an ellipsis, and a cap of 3 renders 3 (AC 7)
Proof: run unit | ✓ C7 The catalog lists only model-invocable skills sorted by name; a 600-ch

**C8** - An incomplete snapshot adds the incomplete-discovery warning line to the catalog message (AC 8)
Proof: run unit | ✓ C8 An incomplete snapshot adds the incomplete-discovery warning line to t

**C9** - Calling `skill` with a `disable-model-invocation` skill returns the not-available-for-model-invocation error (AC 9)
Proof: run unit | ✓ C9 Calling skill with a disable-model-invocation skill returns the not-av

**C10** - A complete discovery with zero model-invocable skills appends no catalog event; removing every skill after one was published appends an empty catalog (AC 10)
Proof: run integration | ✓ C10 A complete discovery with zero model-invocable skills appends no catal

**C11** - A replayed older `skills/catalog-update` without `complete`/`initial` reads as `complete: true`, `initial: false` (AC 6)
Proof: run unit | ✓ C11 A replayed older skills/catalog-update without complete/initial reads

### S3 - User /name invocation

**C12** - `/review-pr now` with a user-invocable `review-pr` sends a step whose input carries its `<skill_content>` block and the literal text (AC 11)
Proof: run integration | ✓ C12 /review-pr now with a user-invocable review-pr sends a step whose inpu

**C13** - `/goal x` with a skill also named `goal` runs the host command and injects no skill (AC 12)
Proof: run integration | ✓ C13 /goal x with a skill also named goal runs the host command and injects

**C14** - `/nope`, an excluded name, and a `user-invocable: false` skill each send plain text with no injection (AC 13)
Proof: run integration | ✓ C14 /nope, an excluded name, and a user-invocable: false skill each send p

**C15** - The `/` menu skills group lists only user-invocable skills, and a `modelInvocable: false` skill description starts with the `[user only]` prefix (AC 14)
Proof: run fe | ✓ C15 The / menu skills group lists only user-invocable skills, and a modelI

### S4 - Skill UI

**C16** - Collapsed row shows the skill icon, `Skill` and the name; `running` adds the highlight class; `failed` with `boom\nstack` shows `boom` instead of the name (AC 15)
Proof: run fe | ✓ C16 Collapsed row shows the skill icon, Skill and the name; running adds t

**C17** - Expanding a settled row shows a card titled `Instructions` with the exact tool output inside a max-height scroll container (AC 16)
Proof: run fe | ✓ C17 Expanding a settled row shows a card titled Instructions with the exac

**C18** - Clicking a sent `/review-pr` token requests `GET /skills/review-pr/source` and shows the text in the right sidebar; a skill without a path renders a plain label (AC 17)
Proof: run fe | ✓ C18 Clicking a sent /review-pr token requests GET /skills/review-pr/source

**C19** - Enter and Space toggle the row and flip `aria-expanded`; the template and `theme.ts` contain no hex/rgb literal, every colour class has a `dark:` pair, and hooks use `dcf-` (AC 18)
Proof: run fe | ✓ C19 Enter and Space toggle the row and flip aria-expanded; the template an

### S5 - Skill settings

**C20** - A settings document with no `skills` group reads as `{ catalogDescriptionMaxLength: 500, excludedSkills: [], customRoots: [], watch: true }` (AC 19)
Proof: run unit | ✓ C20 A settings document with no skills group reads as { catalogDescription

**C21** - Values 2 and 2001, `Bad_Name`, `relative/dir`, 201 excluded names and 21 roots each give `400` `ValidationError` and leave the stored document unchanged (AC 20)
Proof: run integration | ✓ C21 Values 2 and 2001, Bad_Name, relative/dir, 201 excluded names and 21 r

**C22** - Saving `excludedSkills: ["review"]` and cap 10 changes the next catalog without restart and survives a server restart (AC 21)
Proof: run integration | ✓ C22 Saving excludedSkills: ["review"] and cap 10 changes the next catalog

**C23** - The Settings screen renders a `Skills` section with a number field, two list editors and a toggle from the decorated model, and an invalid cap shows an inline message (AC 22)
Proof: run fe | ✓ C23 The Settings screen renders a Skills section with a number field, two

### S6 - Source preview endpoint

**C24** - `GET /skills/review-pr/source` returns its raw text; a 300 KiB file returns 256 KiB with `truncated: true` (AC 23)
Proof: run integration | ✓ C24 GET /skills/review-pr/source returns its raw text; a 300 KiB file retu

**C25** - `GET /skills/Bad_Name/source` gives `400`; unknown and excluded names give `404`; `../etc/passwd` encoded gives `400` and reads nothing (AC 24)
Proof: run integration | ✓ C25 GET /skills/Bad_Name/source gives 400; unknown and excluded names give

**C26** - A request with a foreign Origin to `GET /skills`, `GET /skills/:name/source` and `PUT /settings` gives `403` (Surface)
Proof: run integration | ✓ C26 A request with a foreign Origin to GET /skills, GET /skills/:name/sour

**C27** - A skill body containing `</skill_content>` and `<available_skills>` is escaped in both the tool result and the catalog (AC 7)
Proof: run unit | ✓ C27 A skill body containing </skill_content> and <available_skills> is esc

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| filesystem roots (5) | C1, table-driven over all 5 | - |
| invocation combinations (4) | both C2 · model-only C2 · user-only C2 · neither C2 | - |
| skip reasons (3) | size C3 · symlink C3 · name C3 | - |
| consumers honouring exclusion (3) | catalog C5 · tool C5 · `/name` C5 | - |
| `/name` outcomes (4) | skill C12 · host command C13 · unknown C14 · user-disabled C14 | - |
| skill row states (4) | collapsed C16 · running C16 · failed C16 · expanded C17 | - |
| settings fields (4) | cap C20, C21 · excluded C21, C22 · customRoots C21 · watch C20 | - |
| `GET /skills/:name/source` statuses (4) | 200 C24 · 400 C25 · 404 C25 · 403 C26 | - |
| `PUT /settings` statuses (3) | 200 C22 · 400 C21 · 403 C26 | - |

- Claims naming a status code, route or response shape: C21, C22, C24, C25, C26 - each has an integration proof over HTTP
- No other check claims more than the single case its proof exercises

## Swept

- validation: C3, C21, C25
- failure modes: C4, C8, C27
- idempotency: C10 - an unchanged catalog appends nothing (existing digest)
- authorization: C26
- concurrency: n/a - the registry already single-flights discovery; no new shared writer
- data lifecycle: C11 - older events replay with defaults
- dependency failure: C4
- state transitions: C6, C10
- observability: C3 - one warning per skipped file

## Handoff

**Dispatched:** none
