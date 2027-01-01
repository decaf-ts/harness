# Default project checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx ngc -p tsconfig.app.json --noEmit)`; `npm run lint`
Run suggest: `npx vitest run tests/unit/core/project/suggest.test.ts --reporter=verbose`
Run folders: `npx vitest run tests/integration/core/scoping/project-folders.test.ts --reporter=verbose`
Run http: `npx vitest run tests/integration/server/projects-http.test.ts tests/integration/server/workspace-project-suggest.test.ts --reporter=verbose`
Run dialog: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/harness-new-workspace-dialog/*.spec.ts'`
Run settings: `npm run test:frontend -- '../../../plugins/projects/src/ui/components/harness-project-settings/*.spec.ts'`
Run onboarding: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/onboarding/*.spec.ts' '../../../plugins/workspaces/src/ui/components/first/*.spec.ts'`
Plan: `workdocs/ai/specs/features/default-project/plan.md`

Each backend test title starts with its check id in brackets (`[C1] ...`); the proof names that line.
The frontend runner takes only include globs, so those proofs are judged by exit code.
S4 (criteria 16 and 17) is the owner's data update by hand, outside this build.
15 checks in 3 slices · 3 one-way doors · 0 open.

## Checks

### S1 - The rule ends in Default

**C1** - A folder that matches no other project gives `suggestFor` and `GET /host/directory/project-suggest` `{ projectId: "default", reason: "default" }` (AC 1, door 1)
Proof: run suggest | ✓ [C1]
Proof: run http | ✓ [C1]

**C2** - Default is left out of the folder rule and of the repository rule: Default and A with a folder of one owner give A `repository`, a folder inside a folder of Default gives Default `default` (AC 2)
Proof: run suggest | ✓ [C2]

**C3** - Renamed or paused Default is still suggested by its id `default` (AC 3)
Proof: run suggest | ✓ [C3]

**C4** - Archived or missing Default gives `null` and a new folder stays without a project (AC 4, door 1)
Proof: run suggest | ✓ [C4]
Proof: run http | ✓ [C4]

**C5** - `POST /workspaces` without `projectId` adds the new folder to the rule's project, Default included; `projectId: null` gives no project; an existing workspace keeps its project (AC 5)
Proof: run http | ✓ [C5]

**C6** - Every route that puts a folder in another project moves it with no `409` and no `move` in the body (`POST /projects`, `PATCH /projects/:id`, `PUT /projects/:id/workspaces`, `POST /projects/:id/workspaces`, `POST /workspaces/:id/projects`, `POST /workspaces`): one project holds it, the old main gives its place to the next or has none, the receiving main still needs `reassign`, the folder on disk is untouched (AC 6, door 2)
Proof: run folders | ✓ [C6]
Proof: run http | ✓ [C6]

**C7** - A main checkout leaving Default takes its linked worktrees held by Default with it, and `projectOf` answers the new project for them (AC 7)
Proof: run folders | ✓ [C7]

### S2 - The window shows Default

**C8** - Opening the new-workspace window with a catalog that has Default not archived shows Default in the selector, under its present name (AC 8)
Proof: run dialog | passed

**C9** - A suggestion of another project shows it with the reason line; reason `default` shows Default with no reason line (AC 9)
Proof: run dialog | passed

**C10** - A later folder with no other match, or a failed suggestion request, returns the selector to Default unless a project was chosen by hand (AC 10)
Proof: run dialog | passed

**C11** - Create carries `projectId` only when the project was chosen by hand or a `folder` or `repository` suggestion is shown, and omits it otherwise (early Create omitted, hand "No project" is `null`) (AC 11)
Proof: run dialog | passed

**C12** - Archived Default or an unreadable catalog shows "No project" and Create still registers the workspace (AC 12)
Proof: run dialog | passed

**C13** - Finishing the onboarding step, or creating from the first-workspace screen, with a folder that matches no project puts the workspace in Default (AC 13)
Proof: run http | ✓ [C13]
Proof: run onboarding | passed

**C14** - Adding a folder of another project in the project settings or choosing it in the new-project window shows it in the new project after that one action, with no question and no error (AC 14)
Proof: run settings | passed
Proof: run http | ✓ [C14]

### S3 - The documents

**C15** - The documents say the new behaviour: `instructions.md`, `AGENTS.md`, `PARITY.md`, `workdocs/5-HowToUse.md`, the dialog and settings READMEs and the skill `harness-ui-components` where it names this flow (AC 15)
Proof: `grep -n -q 'reason: "default"' workdocs/ai/project/instructions.md && grep -n -q 'goes into Default' AGENTS.md && grep -n -q 'reason: "default"' PARITY.md && grep -n -q 'ends in the Default project' workdocs/5-HowToUse.md && grep -n -q 'preselects Default' plugins/workspaces/src/ui/components/harness-new-workspace-dialog/README.md && grep -n -q 'no question' plugins/projects/src/ui/components/harness-project-settings/README.md && grep -n -q 'preselects Default' workdocs/ai/skills/harness-ui-components/SKILL.md`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /host/directory/project-suggest` route statuses (2) | 200 C1 · 401 existing guard of the host folder routes (C5) | - |
| `POST /projects/:id/workspaces` route statuses (4) | 201 C6 · 400 C6 · 404 C6 · 401 C6 | - |
| `POST /projects` route statuses (5) | 201 C6 · 400 C6 · 401 C6 · 404 C6 · 409 key in use C6 (existing key check) | - |
| `POST /workspaces` route statuses (4) | 201 C5 · 400 existing workspace registry validation C5 · 401 existing auth guard C5 · 404 C5 | - |
| suggestion rule end, door 1 (3) | Default C1 · archived/missing null C4 · renamed/paused C3 | - |
| folder move, door 2 (6 routes) | POST /projects C6 · PATCH /projects/:id C6 · PUT /projects/:id/workspaces C6 · POST /projects/:id/workspaces C6 · POST /workspaces/:id/projects C6 · POST /workspaces C6 | - |
| window decisions (8) | preselect Default C8 · other suggestion C9 · default suggestion C9 · later no-match C10 · failed request C10 · hand choice C11 · early Create C11 · archived/catalog failure C12 | - |
| documents named in AC 15 (6) | instructions.md C15 · AGENTS.md C15 · PARITY.md C15 · 5-HowToUse.md C15 · component READMEs C15 · harness skills C15 | - |

## Swept

- validation: C1, C4, C11, C12
- failure modes: C10, C12
- idempotency: C5, C6 (the same move twice leaves one holder), C14
- authorization: existing - host folder guard, auth bearer and computer-only checks on the project routes stay as they are
- concurrency: existing - every ProjectService change runs through the one `exclusive` queue, reused by the move (project folders test keeps two concurrent additions)
- data lifecycle: C5, C6 (folder on disk untouched, old main promoted to next or none, worktree follows main checkout C7)
- dependency failure: C10, C12
- state transitions: C2, C3, C6, C7
- observability: n/a - no new log or metric is required by the scope

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none (build only; no Verifier run in this prompt)
- **Boundary:** C1-C15 closed in the working tree (no git commit: the build prompt forbids commit, push, stash, reset and amend)
- **Abandoned:** -
- **Walked:** not walked (no browser validation in this build)
